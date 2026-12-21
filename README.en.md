# vital  

Turns the heart rate from a wrist band into a graph that flows before your eyes.  
One of the "working product samples" made with JibunDev (a demo, not a medical device).  

## System  

```  
Input: Heart rate from a HUAWEI Band 11 (the standard Bluetooth Heart Rate Service 0x180D)  
       or a Gadgetbridge export (SQLite)  
Function: web/live.html (live) / tools/ (record extraction, anomaly detection, page building)  
Output: A graph flowing in Chrome on a smartphone, and a notification when the heart rate leaves the range  
```  

- Live heart rate is handled only inside the smartphone. The server just serves the page and does not receive the heart rate  
- Nothing goes through the manufacturer's app or cloud (No-vendor pair for Gadgetbridge; the band's "HR Data Broadcasts" for live)  

## Usage  

Live: Open https://vital.jibundev.starship.jp/live.html in Chrome on Android.  
On the band, turn on "Settings > HR Data Broadcasts", then tap "バンドにつなぐ" (Connect to band).  
If you don't have a band, "デモ" (Demo) streams a fictional heart rate.  
Change the range via the URL: `live.html?low=45&high=120`  

Records (from a Gadgetbridge export):  

```  
tools/vital_sample_fake.sh _fake/Gadgetbridge 2 1          # Fictional DB (same tables as the real one)  
tools/vital_sample_extract.sh _fake/Gadgetbridge 24 tsv > _fake/samples.tsv  
tools/vital_alert_check.sh 45 120 5 < _fake/samples.tsv     # Outside the range for 5 minutes or more  
tools/vital_page_build.sh 'バイタル（デモ）' 45 120 < _fake/samples.tsv > _site/index.html  
```  

Deploy the pages to a server: `tools/vital_server_setup.sh jibundev-vital vital.jibundev.starship.jp`  

## Tools  

| Tool | What it does |  
|---|---|  
| web/live.html | Receives the heart rate from the band every second and turns it into a flowing graph. Notifies you if it stays outside the range for 10 seconds |  
| tools/vital_sample_fake.sh | Creates a fictional DB with the same table as Gadgetbridge (HUAWEI_ACTIVITY_SAMPLE) |  
| tools/vital_sample_extract.sh | Extracts heart rate, SpO2, and step count from the DB per minute (tsv / json) |  
| tools/vital_alert_check.sh | Picks up intervals where the heart rate stayed outside the range |  
| tools/vital_page_build.sh | Creates a graph page of the records (a single page with no scripts or external files) |  
| tools/vital_server_setup.sh | Places web/ on the server and serves it over https with Caddy (idempotent) |
