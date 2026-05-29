import sqlite3
import shutil
import os

# Copy the History file to a temp file to avoid locks
src = '/home/octa/.gemini/antigravity-browser-profile/Default/History'
dst = '/home/octa/Next_notes/backend/History_temp'

if os.path.exists(src):
    shutil.copyfile(src, dst)
    print("History file copied.")
    
    conn = sqlite3.connect(dst)
    cursor = conn.cursor()
    
    # Query urls table
    cursor.execute("SELECT url, title, visit_count, typed_count, last_visit_time FROM urls ORDER BY last_visit_time DESC LIMIT 100")
    rows = cursor.fetchall()
    
    print("\nLast 100 visited URLs:")
    for row in rows:
        print(f"URL: {row[0]}")
        print(f"Title: {row[1]}")
        print("-" * 50)
        
    conn.close()
    os.remove(dst)
else:
    print("History file not found at path:", src)
