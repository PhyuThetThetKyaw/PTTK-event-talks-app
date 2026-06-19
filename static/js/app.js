// --- Global Application State ---
let state = {
    notes: [],
    meta: {},
    filteredNotes: [],
    selectedNote: null,
    currentCategory: 'all',
    searchQuery: '',
    selectedStyle: 'enthusiastic'
};

// --- DOM Elements ---
const DOM = {
    notesFeed: document.getElementById('notes-feed'),
    loadingState: document.getElementById('loading-state'),
    errorState: document.getElementById('error-state'),
    errorMessage: document.getElementById('error-message'),
    emptyState: document.getElementById('empty-state'),
    
    // Actions & Inputs
    refreshBtn: document.getElementById('refresh-btn'),
    refreshSpinner: document.getElementById('refresh-spinner'),
    refreshIcon: document.getElementById('refresh-icon'),
    retryBtn: document.getElementById('retry-btn'),
    searchInput: document.getElementById('search-input'),
    searchClearBtn: document.getElementById('search-clear-btn'),
    categoryFilters: document.getElementById('category-filters-container'),
    
    // Sidebar Stats
    statTotal: document.getElementById('stat-total').querySelector('.stat-val'),
    statFeatures: document.getElementById('stat-features').querySelector('.stat-val'),
    statAnnouncements: document.getElementById('stat-announcements').querySelector('.stat-val'),
    statIssues: document.getElementById('stat-issues').querySelector('.stat-val'),
    lastFetchedText: document.getElementById('last-fetched-text'),
    statusIndicator: document.getElementById('status-indicator'),
    
    // Composer Drawer
    composerDrawer: document.getElementById('composer-drawer'),
    drawerCloseBtn: document.getElementById('drawer-close-btn'),
    previewBadge: document.getElementById('preview-badge'),
    previewDate: document.getElementById('preview-date'),
    previewContent: document.getElementById('preview-content'),
    styleChips: document.querySelectorAll('.style-chip'),
    tweetTextarea: document.getElementById('tweet-textarea'),
    charCount: document.getElementById('char-count'),
    charCounter: document.getElementById('char-counter'),
    validationMessage: document.getElementById('validation-message'),
    copyTweetBtn: document.getElementById('copy-tweet-btn'),
    tweetShareBtn: document.getElementById('tweet-share-btn'),
    
    // Toast Container
    toastContainer: document.getElementById('toast-container')
};

// --- Event Listeners Setup ---
function setupEventListeners() {
    // Sync actions
    DOM.refreshBtn.addEventListener('click', () => fetchNotes(true));
    DOM.retryBtn.addEventListener('click', () => fetchNotes(true));
    
    // Live Search
    DOM.searchInput.addEventListener('input', handleSearchInput);
    DOM.searchClearBtn.addEventListener('click', clearSearch);
    
    // Filter Chips
    DOM.categoryFilters.addEventListener('click', handleCategoryFilter);
    
    // Composer Drawer Close
    DOM.drawerCloseBtn.addEventListener('click', closeComposerDrawer);
    
    // Template Style Chips
    DOM.styleChips.forEach(chip => {
        chip.addEventListener('click', (e) => {
            DOM.styleChips.forEach(c => c.classList.remove('active'));
            e.currentTarget.classList.add('active');
            state.selectedStyle = e.currentTarget.dataset.style;
            if (state.selectedNote) {
                updateTweetDraft();
            }
        });
    });
    
    // Textarea character monitoring
    DOM.tweetTextarea.addEventListener('input', handleTweetTextChange);
    
    // Action Buttons
    DOM.copyTweetBtn.addEventListener('click', copyTweetToClipboard);
    DOM.tweetShareBtn.addEventListener('click', shareOnTwitter);
    
    // Handle closing composer on ESC key
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            closeComposerDrawer();
        }
    });
}

// --- Fetch API Data ---
async function fetchNotes(forceRefresh = false) {
    showLoading();
    
    // Sync indicator
    DOM.statusIndicator.className = 'status-indicator loading';
    DOM.lastFetchedText.textContent = 'Syncing...';
    
    try {
        const url = `/api/release-notes${forceRefresh ? '?refresh=true' : ''}`;
        const response = await fetch(url);
        
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        
        const data = await response.json();
        
        if (data.status === 'error') {
            throw new Error(data.error || 'Failed to fetch release notes.');
        }
        
        // Update state
        state.notes = data.notes || [];
        state.meta = data.feed_meta || {};
        
        // Refresh UI
        updateStats();
        applyFiltersAndSearch();
        updateSyncTime(data.last_fetched, data.source);
        
        if (data.status === 'warning') {
            showToast('Loaded offline/cached notes: ' + data.error, 'warning');
        } else if (forceRefresh) {
            showToast('Feed successfully refreshed!', 'success');
        }
    } catch (err) {
        console.error(err);
        showError(err.message || 'Unable to connect to server.');
        showToast('Sync failed: ' + (err.message || 'Server error'), 'error');
    }
}

// --- View State Toggles ---
function showLoading() {
    DOM.loadingState.style.display = 'flex';
    DOM.notesFeed.style.display = 'none';
    DOM.errorState.style.display = 'none';
    DOM.emptyState.style.display = 'none';
    DOM.refreshBtn.disabled = true;
    DOM.refreshSpinner.style.display = 'inline-block';
    DOM.refreshIcon.style.display = 'none';
}

function showContent() {
    DOM.loadingState.style.display = 'none';
    DOM.notesFeed.style.display = 'block';
    DOM.errorState.style.display = 'none';
    DOM.emptyState.style.display = 'none';
    DOM.refreshBtn.disabled = false;
    DOM.refreshSpinner.style.display = 'none';
    DOM.refreshIcon.style.display = 'inline-block';
}

function showError(msg) {
    DOM.errorMessage.textContent = msg;
    DOM.loadingState.style.display = 'none';
    DOM.notesFeed.style.display = 'none';
    DOM.errorState.style.display = 'flex';
    DOM.emptyState.style.display = 'none';
    DOM.refreshBtn.disabled = false;
    DOM.refreshSpinner.style.display = 'none';
    DOM.refreshIcon.style.display = 'inline-block';
    
    DOM.statusIndicator.className = 'status-indicator';
    DOM.lastFetchedText.textContent = 'Sync failed';
}

function showEmpty() {
    DOM.loadingState.style.display = 'none';
    DOM.notesFeed.style.display = 'none';
    DOM.errorState.style.display = 'none';
    DOM.emptyState.style.display = 'flex';
    DOM.refreshBtn.disabled = false;
    DOM.refreshSpinner.style.display = 'none';
    DOM.refreshIcon.style.display = 'inline-block';
}

// --- Sync Status & Stats Updates ---
function updateSyncTime(timestamp, source) {
    if (!timestamp) return;
    
    const date = new Date(timestamp * 1000);
    const timeStr = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    
    let sourceLabel = '';
    if (source === 'network') sourceLabel = '(live)';
    if (source === 'cache') sourceLabel = '(cached)';
    if (source === 'cache_fallback') sourceLabel = '(cached fallback)';
    
    DOM.lastFetchedText.textContent = `Synced at ${timeStr} ${sourceLabel}`;
    DOM.statusIndicator.className = 'status-indicator synced';
}

function updateStats() {
    const total = state.notes.length;
    const features = state.notes.filter(n => n.category === 'Feature').length;
    const announcements = state.notes.filter(n => n.category === 'Announcement').length;
    // Sum Issues and Breaking updates together for side panel simplicity
    const issues = state.notes.filter(n => n.category === 'Issue' || n.category === 'Breaking').length;
    
    DOM.statTotal.textContent = total;
    DOM.statFeatures.textContent = features;
    DOM.statAnnouncements.textContent = announcements;
    DOM.statIssues.textContent = issues;
}

// --- Filter & Search Mechanics ---
function handleCategoryFilter(e) {
    const button = e.target.closest('.filter-chip');
    if (!button) return;
    
    // Toggle active class
    const chips = DOM.categoryFilters.querySelectorAll('.filter-chip');
    chips.forEach(chip => chip.classList.remove('active'));
    button.classList.add('active');
    
    state.currentCategory = button.dataset.category;
    applyFiltersAndSearch();
}

function handleSearchInput(e) {
    state.searchQuery = e.target.value.toLowerCase();
    
    // Show/hide clear button
    if (state.searchQuery) {
        DOM.searchClearBtn.style.display = 'block';
    } else {
        DOM.searchClearBtn.style.display = 'none';
    }
    
    applyFiltersAndSearch();
}

function clearSearch() {
    DOM.searchInput.value = '';
    state.searchQuery = '';
    DOM.searchClearBtn.style.display = 'none';
    applyFiltersAndSearch();
    DOM.searchInput.focus();
}

function applyFiltersAndSearch() {
    // 1. Filter by category
    let results = state.notes;
    if (state.currentCategory !== 'all') {
        results = results.filter(n => n.category === state.currentCategory);
    }
    
    // 2. Filter by search input query
    if (state.searchQuery.trim() !== '') {
        const query = state.searchQuery.trim();
        results = results.filter(n => {
            const inText = n.content_text.toLowerCase().includes(query);
            const inCategory = n.category.toLowerCase().includes(query);
            const inDate = n.date.toLowerCase().includes(query);
            return inText || inCategory || inDate;
        });
    }
    
    state.filteredNotes = results;
    
    // 3. Render
    if (state.filteredNotes.length === 0) {
        showEmpty();
    } else {
        renderNotesFeed();
        showContent();
    }
}

// --- Render Feed DOM ---
function renderNotesFeed() {
    DOM.notesFeed.innerHTML = '';
    
    state.filteredNotes.forEach(note => {
        const isSelected = state.selectedNote && state.selectedNote.id === note.id;
        
        const card = document.createElement('article');
        card.className = `note-card ${isSelected ? 'selected' : ''}`;
        card.dataset.id = note.id;
        card.dataset.category = note.category;
        
        card.innerHTML = `
            <div class="note-header">
                <span class="category-badge">${note.category}</span>
                <time class="note-date">${note.date}</time>
            </div>
            <div class="note-body">
                ${note.content_html}
            </div>
            <div class="card-actions">
                <button class="btn-action-share" title="Share this update on X">
                    <svg viewBox="0 0 24 24">
                        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
                    </svg>
                    Tweet
                </button>
            </div>
        `;
        
        // Card Click Handler
        card.addEventListener('click', (e) => {
            // Ignore click if user is selecting text
            const selection = window.getSelection().toString();
            if (selection) return;
            
            // Set selected note
            selectNote(note);
        });
        
        DOM.notesFeed.appendChild(card);
    });
}

// --- Select Note & Composer Drawer Operations ---
function selectNote(note) {
    state.selectedNote = note;
    
    // Highlight card in DOM
    const cards = DOM.notesFeed.querySelectorAll('.note-card');
    cards.forEach(c => {
        if (c.dataset.id === note.id) {
            c.classList.add('selected');
        } else {
            c.classList.remove('selected');
        }
    });
    
    // Populate drawer preview
    DOM.previewBadge.textContent = note.category;
    DOM.previewDate.textContent = note.date;
    DOM.previewContent.textContent = note.content_text;
    
    // Set preview badge theme class matching the category styling
    DOM.previewBadge.className = 'preview-badge';
    // Style text of preview badge directly depending on category color mappings
    let color = 'var(--accent-primary)';
    if (note.category === 'Feature') color = 'var(--cat-feature)';
    if (note.category === 'Announcement') color = 'var(--cat-announcement)';
    if (note.category === 'Change') color = 'var(--cat-change)';
    if (note.category === 'Issue') color = 'var(--cat-issue)';
    if (note.category === 'Breaking') color = 'var(--cat-breaking)';
    DOM.previewBadge.style.color = color;
    
    // Generate draft using current selected style
    updateTweetDraft();
    
    // Open drawer
    DOM.composerDrawer.classList.add('open');
}

function closeComposerDrawer() {
    state.selectedNote = null;
    DOM.composerDrawer.classList.remove('open');
    
    // Unhighlight all cards
    const cards = DOM.notesFeed.querySelectorAll('.note-card');
    cards.forEach(c => c.classList.remove('selected'));
}

// --- Tweet drafting template logic ---
function updateTweetDraft() {
    if (!state.selectedNote) return;
    
    const draftText = generateTweetDraftText(state.selectedNote, state.selectedStyle);
    DOM.tweetTextarea.value = draftText;
    
    validateTweetLength(draftText);
}

function generateTweetDraftText(note, style) {
    const link = note.link || "https://docs.cloud.google.com/bigquery/docs/release-notes";
    const category = note.category;
    let snippet = note.content_text || "";
    
    // Clean snippet spaces/newlines for single line display in tweet template
    snippet = snippet.replace(/\s+/g, ' ').trim();
    
    let boilerplate = "";
    if (style === 'enthusiastic') {
        boilerplate = `🚀 New BigQuery ${category}! \n\n"{snippet}"\n\nDetails: ${link} #GoogleCloud #BigQuery`;
        const maxSnippetLen = 280 - boilerplate.replace("{snippet}", "").length - 3;
        if (snippet.length > maxSnippetLen) {
            snippet = snippet.substring(0, maxSnippetLen) + "...";
        }
        return `🚀 New BigQuery ${category}! \n\n"${snippet}"\n\nDetails: ${link} #GoogleCloud #BigQuery`;
    } 
    
    if (style === 'professional') {
        boilerplate = `Google Cloud has introduced a BigQuery ${category.toLowerCase()}:\n\n"{snippet}"\n\nRead notes: ${link} #GCP #DataEngineering`;
        const maxSnippetLen = 280 - boilerplate.replace("{snippet}", "").length - 3;
        if (snippet.length > maxSnippetLen) {
            snippet = snippet.substring(0, maxSnippetLen) + "...";
        }
        return `Google Cloud has introduced a BigQuery ${category.toLowerCase()}:\n\n"${snippet}"\n\nRead notes: ${link} #GCP #DataEngineering`;
    }
    
    // Default 'short'
    boilerplate = `BigQuery ${category}: {snippet} ${link} #BigQuery`;
    const maxSnippetLen = 280 - boilerplate.replace("{snippet}", "").length - 3;
    if (snippet.length > maxSnippetLen) {
        snippet = snippet.substring(0, maxSnippetLen) + "...";
    }
    return `BigQuery ${category}: ${snippet} ${link} #BigQuery`;
}

function handleTweetTextChange(e) {
    validateTweetLength(e.target.value);
}

function validateTweetLength(text) {
    const len = text.length;
    DOM.charCount.textContent = len;
    
    // Remove warning/error states
    DOM.charCounter.className = 'char-counter';
    DOM.validationMessage.textContent = '';
    DOM.tweetShareBtn.disabled = false;
    DOM.copyTweetBtn.disabled = false;
    
    if (len === 0) {
        DOM.tweetShareBtn.disabled = true;
        DOM.copyTweetBtn.disabled = true;
    } else if (len > 250 && len <= 280) {
        DOM.charCounter.classList.add('warning');
    } else if (len > 280) {
        DOM.charCounter.classList.add('error');
        DOM.validationMessage.textContent = 'Character limit exceeded (max 280)';
        DOM.tweetShareBtn.disabled = true;
    }
}

// --- Action Executers ---
async function copyTweetToClipboard() {
    const text = DOM.tweetTextarea.value;
    if (!text) return;
    
    try {
        await navigator.clipboard.writeText(text);
        showToast('📋 Draft copied to clipboard!', 'success');
    } catch (err) {
        console.error(err);
        showToast('Failed to copy text.', 'error');
    }
}

function shareOnTwitter() {
    const text = DOM.tweetTextarea.value;
    if (!text || text.length > 280) return;
    
    const tweetUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
    window.open(tweetUrl, '_blank', 'noopener,noreferrer');
    showToast('🐦 Opening X (Twitter) Web Intent...', 'success');
}

// --- Toast System ---
function showToast(message, type = 'success') {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    
    let icon = '⚡';
    if (type === 'success') icon = '✅';
    if (type === 'warning') icon = '⚠️';
    if (type === 'error') icon = '❌';
    
    toast.innerHTML = `
        <span class="toast-icon">${icon}</span>
        <span class="toast-text">${message}</span>
    `;
    
    DOM.toastContainer.appendChild(toast);
    
    // Trigger slide out and deletion
    setTimeout(() => {
        toast.classList.add('hide');
        toast.addEventListener('animationend', () => {
            toast.remove();
        });
    }, 4000);
}

// --- Initialize App ---
document.addEventListener('DOMContentLoaded', () => {
    setupEventListeners();
    fetchNotes(false); // Initial load (loads cached if available and fresh, otherwise fetches)
});
