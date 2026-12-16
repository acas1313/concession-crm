"""Adds "weekly auto-download" to MediaDock for Instagram 1.14.10.

Every week from the chosen day and hour, MediaDock checks each saved Instagram creator for new
posts (photos only, captions saved), one creator at a time: the next starts only when no Instagram
download is running and the chosen number of minutes has passed since the last one finished, so
Instagram sees a slow, spread-out pattern. A missed time (Mac asleep or app closed) carries on at
the next chance. Turn it on in Preferences.

Also: "Run weekly check now" on Saved creators, and a "how far back" choice per saved creator
(downloads stop scrolling once 4 posts in a row are older than that).

Run:  python3 -I patch_weekly.py "/Applications/MediaDock for Instagram.app"
Undo: restore the copy of the app saved next to this file.
"""
import sys
from pathlib import Path

app = Path(sys.argv[1]) / "Contents/Resources/app"
MARK = "autoWeekly"


def patch(rel, old, new):
    p = app / rel
    s = p.read_text(encoding="utf-8")
    if s.count(old) != 1:
        raise SystemExit(f"{rel}: expected text found {s.count(old)} times; MediaDock version changed? Nothing more patched.")
    p.write_text(s.replace(old, new), encoding="utf-8")


if MARK in (app / "src/preferences.mjs").read_text(encoding="utf-8"):
    raise SystemExit("Already patched.")

# 1. The setting: on/off, weekday (0 = Sunday) and hour.
patch("src/preferences.mjs",
      "captions:false,description:false,captionLanguages:'en.*,en'};",
      "captions:false,description:false,captionLanguages:'en.*,en',autoWeekly:false,autoWeekday:6,autoHour:10,autoGapMin:20};")
patch("src/preferences.mjs",
      "['closeToTray','notifications','preventSleep','autoRetry','tiktokBrowser','captions','description']",
      "['closeToTray','notifications','preventSleep','autoRetry','tiktokBrowser','captions','description','autoWeekly']")
patch("src/preferences.mjs",
      "diskReserveMB:reserve,organization:naming(input.organization),captionLanguages:languages};",
      "diskReserveMB:reserve,organization:naming(input.organization),captionLanguages:languages,"
      "autoWeekday:Math.min(6,Math.max(0,Math.trunc(Number(input.autoWeekday??defaults.autoWeekday))||0)),"
      "autoHour:Math.min(23,Math.max(0,Math.trunc(Number(input.autoHour??defaults.autoHour))||0)),"
      "autoGapMin:Math.min(240,Math.max(5,Math.trunc(Number(input.autoGapMin??defaults.autoGapMin))||20))};")

# 2. The timer, next to the existing saved-creator story checks. A round starts at the weekly time,
#    or when the "Run weekly check now" button sets autoWeeklyManual.
patch("src/main.mjs",
      "const prefs=()=>preferences(state.value.settings);",
      "const prefs=()=>preferences(state.value.settings);\nlet weeklyKick=null; // set once the app is ready; starts a weekly check pass right away\n"
      "// How far back a saved creator's downloads go (days; 0 = everything), and the From date that gives.\n"
      "const backDaysValue=v=>{const n=Math.trunc(Number(v));return [0,30,90,180,365].includes(n)?n:90;};\n"
      "const fromFor=f=>{const n=Number(f?.backDays)||0;return n?new Date(Date.now()-n*86400000).toISOString().slice(0,10):'';};")
patch("src/main.mjs",
      "setTimeout(()=>void storyChecks(),60*1000).unref();setInterval(()=>void storyChecks(),20*60*1000).unref();",
      "setTimeout(()=>void storyChecks(),60*1000).unref();setInterval(()=>void storyChecks(),20*60*1000).unref();\n"
      "  // Weekly auto-download (added): from the chosen weekday and hour (or when Run weekly check now is clicked), check saved\n"
      "  // Instagram creators for new photos one at a time (descriptions saved). The next creator starts only when no Instagram\n"
      "  // download is queued or running and autoGapMin minutes have passed since the last one finished. A missed time carries on.\n"
      "  const weeklySlot=(now,day,hour)=>{const d=new Date(now);d.setHours(hour,0,0,0);d.setDate(d.getDate()-((d.getDay()-day+7)%7));if(d.getTime()>now)d.setDate(d.getDate()-7);return d.getTime();};\n"
      "  const weeklyChecks=async()=>{const p=prefs(),s=state.value.settings;if(isTest||quitting||updating||repairRunning||queuePaused)return;\n"
      "    const slot=Math.max(p.autoWeekly?weeklySlot(Date.now(),p.autoWeekday,p.autoHour):0,s.autoWeeklyManual||0);if(!slot)return;\n"
      "    if(s.autoWeeklySlot!==slot){if((s.autoWeeklyRanAt||0)>=slot)return;s.autoWeeklySlot=slot;s.autoWeeklyDone=[];s.autoWeeklyIdleSince=0;await state.save();notify();}\n"
      "    if((s.autoWeeklyRanAt||0)>=slot)return;\n"
      "    if(state.value.jobs.some(j=>j.platform==='instagram'&&['queued','running','retrying'].includes(j.status))){s.autoWeeklyIdleSince=0;return;}\n"
      "    if(!s.autoWeeklyIdleSince){s.autoWeeklyIdleSince=Date.now();await state.save();notify();}\n"
      "    if((s.autoWeeklyDone||[]).length&&Date.now()-s.autoWeeklyIdleSince<p.autoGapMin*60*1000)return;\n"
      "    // A round's download that stopped (app closed or restarted, or an error) gets one fresh try: it skips saved files and,\n"
      "    // with a how-far-back date, stops at that date. Instagram can't resume mid-profile after a restart.\n"
      "    const stalled=state.value.jobs.find(j=>j.weeklySlot===slot&&['paused','error'].includes(j.status)&&!j.weeklyRetried&&!j.weeklyRetry);\n"
      "    const stalledFav=stalled&&(state.value.favorites||[]).find(f=>f.platform==='instagram'&&f.username.toLowerCase()===String(stalled.username||'').toLowerCase());\n"
      "    if(stalled){stalled.weeklyRetried=true;await state.save();if(stalledFav){const {folderId,checkedAt,...f}=stalledFav;try{const job=jobFromInput({...f,mode:'new',kind:'photo',includeReels:false,description:true,quality:'best',from:fromFor(stalledFav)},'Weekly check (retry)');job.weeklySlot=slot;job.weeklyRetry=true;await enqueue([job]);s.autoWeeklyIdleSince=0;await state.save();notify();}catch(error){console.error(error);}}return;}\n"
      "    const next=(state.value.favorites||[]).find(f=>f.platform==='instagram'&&!(s.autoWeeklyDone||[]).includes(f.username.toLowerCase()));\n"
      "    if(!next){s.autoWeeklyRanAt=Date.now();await state.save();notify();return;}\n"
      "    const {folderId,checkedAt,...f}=next;\n"
      "    try{const job=jobFromInput({...f,mode:'since',kind:'photo',includeReels:false,description:true,quality:'best',from:fromFor(next)},'Weekly check');job.weeklySlot=slot;await enqueue([job]);s.autoWeeklyDone=[...(s.autoWeeklyDone||[]),next.username.toLowerCase()];s.autoWeeklyIdleSince=0;await state.save();notify();}catch(error){console.error(error);}};\n"
      "  weeklyKick=()=>void weeklyChecks();\n"
      "  setTimeout(()=>void weeklyChecks(),90*1000).unref();setInterval(()=>void weeklyChecks(),60*1000).unref();")
# The button's action, and the round's progress for the status line.
patch("src/main.mjs",
      "  downloadCreator:({id,quality})=>{",
      "  runWeeklyNow:async()=>{const s=state.value.settings;if(!(state.value.favorites||[]).some(f=>f.platform==='instagram'))throw Error('Save at least one Instagram creator first.');"
      "if(s.autoWeeklySlot&&!((s.autoWeeklyRanAt||0)>=s.autoWeeklySlot))throw Error('A weekly check is already running. It carries on one creator at a time.');"
      "s.autoWeeklyManual=Date.now();await state.save();weeklyKick?.();notify();return true;},\n"
      "  downloadCreator:({id,quality})=>{")
patch("src/main.mjs",
      "preferences:prefs(),",
      "preferences:prefs(),weekly:(()=>{const s=state.value.settings;return {total:(state.value.favorites||[]).filter(f=>f.platform==='instagram').length,done:(s.autoWeeklyDone||[]).length,"
      "active:Boolean(s.autoWeeklySlot)&&!((s.autoWeeklyRanAt||0)>=s.autoWeeklySlot),ranAt:s.autoWeeklyRanAt||0,idleSince:s.autoWeeklyIdleSince||0};})(),")

# 3. The controls in Preferences.
days = "".join(f'<option value="{i}">{d}</option>' for i, d in enumerate(
    ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]))
hours = "".join(f'<option value="{h}">{(h % 12) or 12}:00 {"AM" if h < 12 else "PM"}</option>' for h in range(24))
patch("ui/index.html",
      '<label class="check-line"><input id="pref-description" type="checkbox"> Save descriptions by default</label>',
      '<label class="check-line"><input id="pref-description" type="checkbox"> Save descriptions by default</label>'
      '<label class="check-line"><input id="pref-autoWeekly" type="checkbox"> Every week, download new photos from saved Instagram creators</label>'
      f'<div class="button-row"><select id="pref-autoWeekday" aria-label="Weekly download day">{days}</select>'
      f'<select id="pref-autoHour" aria-label="Weekly download time">{hours}</select></div>'
      '<label for="pref-autoGapMin">Minutes to wait between creators</label><input id="pref-autoGapMin" type="number" min="5" max="240" step="5">'
      '<p class="hint">Photos only, with descriptions. Creators are checked one at a time, spaced out so Instagram sees a slow pattern. Keep MediaDock open in the tray; a missed time carries on at the next chance.</p>')
patch("ui/extended.mjs",
      "const bools=['closeToTray','notifications','preventSleep','autoRetry','tiktokBrowser','captions','description'];",
      "const bools=['closeToTray','notifications','preventSleep','autoRetry','tiktokBrowser','captions','description','autoWeekly'];")
patch("ui/extended.mjs",
      "captionLanguages:$('pref-captionLanguages').value,organization:",
      "captionLanguages:$('pref-captionLanguages').value,autoWeekday:$('pref-autoWeekday').value,autoHour:$('pref-autoHour').value,autoGapMin:$('pref-autoGapMin').value,organization:")
patch("ui/extended.mjs",
      "$('pref-captionLanguages').value=p.captionLanguages;",
      "$('pref-captionLanguages').value=p.captionLanguages;$('pref-autoWeekday').value=String(p.autoWeekday);$('pref-autoHour').value=String(p.autoHour);$('pref-autoGapMin').value=p.autoGapMin;")
# 4. "Run weekly check now" button and status on the Saved creators page.
patch("ui/index.html",
      '<h1>Saved creators</h1><p>Download new posts using your existing duplicate records.</p></div></div>',
      '<h1>Saved creators</h1><p>Download new posts using your existing duplicate records.</p></div>'
      '<div class="weekly-run"><button type="button" id="weekly-run-now" class="primary">Run weekly check now</button>'
      '<p id="weekly-status" class="hint" role="status"></p></div></div>')
patch("ui/extended.mjs",
      "$('hide-to-tray').onclick=()=>action('hideToTray');",
      "$('hide-to-tray').onclick=()=>action('hideToTray');"
      "$('weekly-run-now').onclick=async()=>{const ok=await action('runWeeklyNow',{});if(ok)notice('Weekly check started: saved Instagram creators are checked one at a time.');};")
patch("ui/extended.mjs",
      "function render(data){",
      "function render(data){const w=data.weekly;if(w){const gap=data.preferences?.autoGapMin??20;$('weekly-run-now').disabled=w.active||!w.total;"
      "$('weekly-status').textContent=!w.total?'Save Instagram creators below to use the weekly check.':w.active?`Weekly check running: ${w.done} of ${w.total} creators started. Each next one starts ${gap} minutes after the previous download finishes.`"
      ":w.ranAt?`Last weekly check finished ${new Date(w.ranAt).toLocaleString([], {weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}.`:'No weekly check has run yet.';}")
# 5. "How far back" per saved creator, used by Download new posts, folder downloads and the weekly check.
patch("src/main.mjs",
      "  saveCreator:async({platform,url,label,folderId})=>{",
      "  setCreatorBack:async({id,backDays})=>{const f=(state.value.favorites||[]).find(item=>item.id===id);if(!f)throw Error('This saved creator was removed.');f.backDays=backDaysValue(backDays);await state.save();notify();return f;},\n"
      "  saveCreator:async({platform,url,label,folderId,backDays})=>{")
patch("src/main.mjs",
      "favorite.label=String(label||source.username).slice(0,100);",
      "favorite.label=String(label||source.username).slice(0,100);if(backDays!==undefined)favorite.backDays=backDaysValue(backDays);")
patch("src/main.mjs",
      "return addJob({...favorite,mode:'since',quality});},",
      "return addJob({...favorite,mode:'since',quality,from:fromFor(favorite)});},")
patch("src/main.mjs",
      "jobFromInput({...favorite,mode:'since',quality})",
      "jobFromInput({...favorite,mode:'since',quality,from:fromFor(favorite)})")
# Stop paging a profile once 4 posts in a row are older than the From date (up to 3 pinned posts can sit on top).
patch("vendor/instagram/extension/runner.mjs",
      "      if (job.sinceLast && job.knownRun >= SINCE_STOP) break;",
      "      if (job.options.from && post.timestamp) { const day = new Date(post.timestamp * 1000).toISOString().slice(0,10); job.oldRun = day < job.options.from ? (job.oldRun || 0) + 1 : 0; if (job.oldRun >= SINCE_STOP) break; }\n"
      "      if (job.sinceLast && job.knownRun >= SINCE_STOP) break;")
patch("vendor/instagram/extension/runner.mjs",
      "    const caughtUp = job.sinceLast && (job.knownRun || 0) >= SINCE_STOP;",
      "    const caughtUp = (job.sinceLast && (job.knownRun || 0) >= SINCE_STOP) || Boolean(job.options.from && (job.oldRun || 0) >= SINCE_STOP);")
back_opts = [("30", "Last 30 days"), ("90", "Last 90 days"), ("180", "Last 6 months"), ("365", "Last year"), ("0", "Everything")]
patch("ui/index.html",
      '<select id="favorite-folder" aria-label="Folder for this creator"><option value="">No folder</option></select>',
      '<select id="favorite-folder" aria-label="Folder for this creator"><option value="">No folder</option></select>'
      '<select id="favorite-back" aria-label="How far back to download">'
      + "".join(f'<option value="{v}"{" selected" if v == "90" else ""}>{t}</option>' for v, t in back_opts) + '</select>')
patch("ui/studio.mjs",
      "action('saveCreator',{platform:$('favorite-platform').value,url:$('favorite-url').value,folderId:$('favorite-folder').value})",
      "action('saveCreator',{platform:$('favorite-platform').value,url:$('favorite-url').value,folderId:$('favorite-folder').value,backDays:$('favorite-back').value})")
js_opts = ",".join(f"[{v},'{t}']" for v, t in back_opts)
patch("ui/studio.mjs",
      '<button class="primary" data-favorite-download="${item.id}">Download new posts</button>',
      '<select class="folder-select" data-favorite-back="${item.id}" aria-label="How far back to download for ${escape(item.label||item.username)}">'
      '${[' + js_opts + '].map(([v,t])=>`<option value="${v}" ${Number(item.backDays??0)===v?"selected":""}>${t}</option>`).join("")}</select>'
      '<button class="primary" data-favorite-download="${item.id}">Download new posts</button>')
patch("ui/studio.mjs",
      "$('favorite-list').addEventListener('change',event=>{const id=event.target.dataset.favoriteFolder;",
      "$('favorite-list').addEventListener('change',event=>{const back=event.target.dataset.favoriteBack;if(back){void action('setCreatorBack',{id:back,backDays:event.target.value},'Saved: how far back to download for this creator.');return;}const id=event.target.dataset.favoriteFolder;")
# 6. A download that stops with "Instagram's next-page request hasn't been seen yet" scrolls the profile in the
#    Instagram window by itself (as MediaDock's likes refresh already does) and carries on, up to 2 times.
patch("src/instagram.mjs",
      "try {await runWithAccounts(ig,{pool:this.pool,save,persist,",
      "try {for(let attempt=0;;attempt++){try{await runWithAccounts(ig,{pool:this.pool,save,persist,")
patch("src/instagram.mjs",
      "fetcher:this.fetcher})});",
      "fetcher:this.fetcher})});break;}catch(error){if(error?.code!=='session'||attempt>=2||this.paused)throw error;"
      "ig.message='Scrolling the profile in the Instagram window so the download can carry on…';job.message=ig.message;this.emit();"
      "if(!await this.prepare('main',{options:ig.options,source:ig.source||'posts'}).catch(()=>false))throw error;await sleep(3000);}}")
print("Patched.")
