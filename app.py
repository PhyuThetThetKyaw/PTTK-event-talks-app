import time
import requests
import feedparser
from bs4 import BeautifulSoup
import hashlib
from flask import Flask, jsonify, render_template, request

app = Flask(__name__)

# Simple in-memory cache configuration
CACHE_DURATION = 900  # 15 minutes
cache = {
    "last_fetched": 0,
    "notes": [],
    "feed_meta": {}
}

FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"

def parse_entry_content(date, link, content_html, raw_updated):
    """Parses and splits the entry content HTML into individual update cards."""
    soup = BeautifulSoup(content_html, 'html.parser')
    updates = []
    
    h3_tags = soup.find_all('h3')
    
    # If no h3 headers, treat the entire entry as a single update
    if not h3_tags:
        text = soup.get_text(separator=' ').strip()
        id_str = f"{link}#update#{text[:50]}"
        unique_id = hashlib.md5(id_str.encode('utf-8')).hexdigest()
        updates.append({
            "id": unique_id,
            "date": date,
            "link": link,
            "updated_raw": raw_updated,
            "category": "Update",
            "content_html": content_html,
            "content_text": text
        })
        return updates
        
    for h3 in h3_tags:
        category = h3.get_text().strip()
        
        # Accumulate siblings until the next h3 tag
        sibling_html = []
        sibling_text_parts = []
        sibling = h3.next_sibling
        while sibling and sibling.name != 'h3':
            if sibling.name:  # It's a tag (p, a, code, etc.)
                sibling_html.append(str(sibling))
                sibling_text_parts.append(sibling.get_text().strip())
            elif sibling.string and sibling.string.strip():  # Text node
                sibling_html.append(str(sibling))
                sibling_text_parts.append(sibling.string.strip())
            sibling = sibling.next_sibling
            
        content_html_segment = "".join(sibling_html).strip()
        # Clean text formatting, filter empty space
        content_text_segment = " ".join([p for p in sibling_text_parts if p]).strip()
        
        # Create a stable unique ID
        id_str = f"{link}#{category}#{content_text_segment[:50]}"
        unique_id = hashlib.md5(id_str.encode('utf-8')).hexdigest()
        
        updates.append({
            "id": unique_id,
            "date": date,
            # Anchor tag style link
            "link": f"{link}#{category.lower()}",
            "updated_raw": raw_updated,
            "category": category,
            "content_html": content_html_segment,
            "content_text": content_text_segment
        })
        
    return updates

def fetch_and_parse_feed():
    """Fetches the Google Cloud BigQuery Release Notes Feed and parses it."""
    try:
        response = requests.get(FEED_URL, timeout=15)
        response.raise_for_status()
    except Exception as e:
        raise Exception(f"Failed to fetch release notes feed: {str(e)}")
        
    feed_data = feedparser.parse(response.text)
    
    # Store feed metadata
    meta = {
        "title": getattr(feed_data.feed, "title", "BigQuery - Release notes"),
        "updated": getattr(feed_data.feed, "updated", ""),
        "link": getattr(feed_data.feed, "link", "https://docs.cloud.google.com/bigquery/docs/release-notes")
    }
    
    all_notes = []
    for entry in feed_data.entries:
        date = entry.title
        link = entry.link
        updated_raw = entry.updated
        content_html = entry.content[0].value if hasattr(entry, 'content') else entry.summary
        
        entry_notes = parse_entry_content(date, link, content_html, updated_raw)
        all_notes.extend(entry_notes)
        
    return meta, all_notes

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/release-notes')
def get_release_notes():
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    current_time = time.time()
    
    # Check if cache is missing or expired, or if refresh is forced
    if force_refresh or not cache["notes"] or (current_time - cache["last_fetched"]) > CACHE_DURATION:
        try:
            meta, notes = fetch_and_parse_feed()
            cache["notes"] = notes
            cache["feed_meta"] = meta
            cache["last_fetched"] = current_time
            status = "success"
            source = "network"
        except Exception as e:
            # If network fetch fails, fallback to cache if available
            if cache["notes"]:
                notes = cache["notes"]
                meta = cache["feed_meta"]
                status = "warning"
                source = "cache_fallback"
                error_msg = f"Network fetch failed. Loaded cached data. Error: {str(e)}"
                return jsonify({
                    "status": status,
                    "source": source,
                    "error": error_msg,
                    "last_fetched": cache["last_fetched"],
                    "feed_meta": meta,
                    "notes": notes
                })
            else:
                return jsonify({
                    "status": "error",
                    "error": str(e)
                }), 500
    else:
        notes = cache["notes"]
        meta = cache["feed_meta"]
        status = "success"
        source = "cache"
        
    return jsonify({
        "status": status,
        "source": source,
        "last_fetched": cache["last_fetched"],
        "feed_meta": meta,
        "notes": notes
    })

if __name__ == '__main__':
    app.run(debug=True, port=8080)
