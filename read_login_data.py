import sqlite3
import shutil
import os

src = '/home/octa/.gemini/antigravity-browser-profile/Default/Login Data'
dst = '/home/octa/Next_notes/backend/Login_Data_temp'

if os.path.exists(src):
    shutil.copyfile(src, dst)
    print("Login Data file copied.")
    
    conn = sqlite3.connect(dst)
    cursor = conn.cursor()
    
    # Query logins table
    cursor.execute("SELECT origin_url, username_value, password_value FROM logins")
    rows = cursor.fetchall()
    
    print(f"\nFound {len(rows)} saved logins:")
    for row in rows:
        print(f"Origin URL: {row[0]}")
        print(f"Username: {row[1]}")
        # Note: password_value is encrypted, but we can print its length and hex representation
        password_bytes = row[2]
        print(f"Password length: {len(password_bytes) if password_bytes else 0}")
        print(f"Password hex: {password_bytes.hex() if password_bytes else ''}")
        print("-" * 50)
        
    conn.close()
    os.remove(dst)
else:
    print("Login Data file not found at path:", src)
