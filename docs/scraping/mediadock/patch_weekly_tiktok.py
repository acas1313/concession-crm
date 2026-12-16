"""Extends MediaDock's weekly auto-download (patch_weekly.py) to saved TikTok creators.

Run patch_weekly.py first, then this. After the weekly round has checked the saved Instagram
creators it checks each saved TikTok creator for new posts (videos and photo posts, with captions
and descriptions saved), one at a time with the same wait between creators.

Run:  python3 -I patch_weekly_tiktok.py "/Applications/MediaDock.app"
Then: codesign --force --deep --sign - "/Applications/MediaDock.app"
"""
import sys
from pathlib import Path

app = Path(sys.argv[1]) / "Contents/Resources/app"
MARK = "weeklyKey"
main = (app / "src/main.mjs").read_text(encoding="utf-8")
if "autoWeekly" not in main:
    raise SystemExit("Run patch_weekly.py first.")
if MARK in main:
    raise SystemExit("Already patched.")

edits = [
    # One name per saved creator in the round's done-list. Instagram keeps the bare username so a round in progress carries on.
    ("src/main.mjs",
     "let weeklyKick=null;",
     "const WEEKLY=['instagram','tiktok'],weeklyKey=f=>(f.platform==='instagram'?'':f.platform+':')+String(f.username||'').toLowerCase();\nlet weeklyKick=null;"),
    # Wait while any Instagram or TikTok download is queued or running.
    ("src/main.mjs",
     "if(state.value.jobs.some(j=>j.platform==='instagram'&&['queued','running','retrying'].includes(j.status))){s.autoWeeklyIdleSince=0;return;}",
     "if(state.value.jobs.some(j=>WEEKLY.includes(j.platform)&&['queued','running','retrying'].includes(j.status))){s.autoWeeklyIdleSince=0;return;}"),
    # Next creator: Instagram ones first, then TikTok.
    ("src/main.mjs",
     "const next=(state.value.favorites||[]).find(f=>f.platform==='instagram'&&!(s.autoWeeklyDone||[]).includes(f.username.toLowerCase()));",
     "const next=WEEKLY.flatMap(p=>(state.value.favorites||[]).filter(f=>f.platform===p)).find(f=>!(s.autoWeeklyDone||[]).includes(weeklyKey(f)));"),
    ("src/main.mjs",
     "try{const job=jobFromInput({...f,mode:'since',kind:'photo',includeReels:false,description:true,quality:'best',from:fromFor(next)},'Weekly check');job.weeklySlot=slot;await enqueue([job]);s.autoWeeklyDone=[...(s.autoWeeklyDone||[]),next.username.toLowerCase()];",
     "try{const job=jobFromInput(next.platform==='tiktok'?{...f,mode:'since',captions:true,description:true,quality:'best'}:{...f,mode:'since',kind:'photo',includeReels:false,description:true,quality:'best',from:fromFor(next)},'Weekly check');job.weeklySlot=slot;await enqueue([job]);s.autoWeeklyDone=[...(s.autoWeeklyDone||[]),weeklyKey(next)];"),
    ("src/main.mjs",
     "if(!(state.value.favorites||[]).some(f=>f.platform==='instagram'))throw Error('Save at least one Instagram creator first.');",
     "if(!(state.value.favorites||[]).some(f=>WEEKLY.includes(f.platform)))throw Error('Save at least one Instagram or TikTok creator first.');"),
    ("src/main.mjs",
     "return {total:(state.value.favorites||[]).filter(f=>f.platform==='instagram').length,",
     "return {total:(state.value.favorites||[]).filter(f=>WEEKLY.includes(f.platform)).length,"),
    # Wording.
    ("ui/index.html",
     "Every week, download new photos from saved Instagram creators</label>",
     "Every week, download new posts from saved Instagram and TikTok creators</label>"),
    ("ui/index.html",
     "Photos only, with descriptions. Creators are checked one at a time, spaced out so Instagram sees a slow pattern.",
     "Instagram: photos only, with descriptions. TikTok: new posts with captions and descriptions. Creators are checked one at a time, spaced out so each site sees a slow pattern."),
    ("ui/extended.mjs",
     "notice('Weekly check started: saved Instagram creators are checked one at a time.');",
     "notice('Weekly check started: saved Instagram and TikTok creators are checked one at a time.');"),
    ("ui/extended.mjs",
     "'Save Instagram creators below to use the weekly check.'",
     "'Save Instagram or TikTok creators below to use the weekly check.'"),
]

texts = {}
for rel, old, new in edits:
    s = texts.setdefault(rel, (app / rel).read_text(encoding="utf-8"))
    if s.count(old) != 1:
        raise SystemExit(f"{rel}: expected text found {s.count(old)} times; nothing was changed.\n  {old[:90]}")
    texts[rel] = s.replace(old, new)
for rel, s in texts.items():
    (app / rel).write_text(s, encoding="utf-8")
print("Patched: weekly check now includes TikTok.")
