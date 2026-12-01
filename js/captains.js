document.addEventListener("DOMContentLoaded",async()=>{
  const {$,esc,setStatus,nav,live}=SRGF;
  const message=$("captainAccessMessage");
  const card=$("captainTableCard");
  const body=$("captainPlayersBody");
  const teamFilter=$("captainTeamFilter");
  const playerTrigger=$("captainPlayerTrigger");
  const playerSelected=$("captainPlayerSelected");
  const playerDropdown=$("captainPlayerDropdown");
  const playerSearch=$("captainPlayerSearch");
  const playerOptions=$("captainPlayerOptions");
  const filterCount=$("captainFilterCount");
  let loading=false,loaded=false,players=[],selectedPlayer="";
  let formResponsesLoaded=false,formResponseHeaders=[],formResponseRows=[],formResponsesLoading=false;
  const directorySection=$("captainDirectory");
  const formResponsesSection=$("captainFormResponses");
  const directoryTab=$("captainDirectoryTab");
  const formResponsesTab=$("captainFormResponsesTab");
  const formResponsesMessage=$("formResponsesMessage");
  const formResponsesCard=$("formResponsesCard");
  const formResponsesHead=$("formResponsesHead");
  const formResponsesBody=$("formResponsesBody");
  const formResponsesCount=$("formResponsesCount");
  const captainNominationFilter=$("captainNominationFilter");
  const captainNominationFilterWrap=$("captainNominationFilterWrap");

  // Private Captain Directory cache: only read or render it after the role check.
  // Successful live responses replace the cache; failed requests keep cached data visible.
  const DIRECTORY_CACHE_KEY="SRGF_CAPTAIN_DIRECTORY_CACHE_V1";
  const FORM_RESPONSES_CACHE_KEY="SRGF_CAPTAIN_FORM_RESPONSES_CACHE_V1";
  const SYNC_RETRY_MS=15000;
  let directorySyncTimer=null,formResponsesSyncTimer=null;
  function readCaptainCache(key){
    try{const value=JSON.parse(localStorage.getItem(key)||"null");return value&&typeof value==="object"?value:null;}catch(_){return null;}
  }
  function writeCaptainCache(key,value){
    try{localStorage.setItem(key,JSON.stringify({...value,cachedAt:new Date().toISOString()}));}catch(_){}
  }
  function scheduleDirectorySync(delay=SYNC_RETRY_MS){
    clearTimeout(directorySyncTimer);
    directorySyncTimer=setTimeout(()=>syncDirectory(),delay);
  }
  function scheduleFormResponsesSync(delay=SYNC_RETRY_MS){
    clearTimeout(formResponsesSyncTimer);
    formResponsesSyncTimer=setTimeout(()=>syncFormResponses(),delay);
  }

  function selectCaptainTab(tab){
    const showResponses=tab==="responses";
    directorySection.classList.toggle("hidden",showResponses);
    formResponsesSection.classList.toggle("hidden",!showResponses);
    directoryTab.classList.toggle("btn-primary",!showResponses);
    formResponsesTab.classList.toggle("btn-primary",showResponses);
    directoryTab.setAttribute("aria-selected",String(!showResponses));
    formResponsesTab.setAttribute("aria-selected",String(showResponses));
    if(showResponses&&!formResponsesLoaded)loadFormResponses();
  }
  function shortFormHeader(header,index){
    if(index===16)return "Whatspp";
    if(index===21)return "Availability";
    let label=String(header||"").trim();
    label=label.replace(/rank your sports by priority/ig,"").replace(/\s{2,}/g," ").replace(/^\s*[-:–—|]+\s*|\s*[-:–—|]+\s*$/g,"").trim();
    if(label.toLowerCase().includes("nomination for") && label.toLowerCase().includes("nominate as a player"))return "Captain?";
    // Remove common form-question wording while preserving the actual field meaning.
    label=label
      .replace(/^please\s+(?:select|enter|provide|write|mention|choose|specify)\s+/i,"")
      .replace(/^kindly\s+(?:select|enter|provide|write|mention|choose|specify)\s+/i,"")
      .replace(/^(?:what is|what's|which is|which are|please tell us)\s+(?:your|the)\s+/i,"")
      .replace(/^(?:your|the)\s+/i,"")
      .replace(/[?:]+$/g,"")
      .replace(/\s+/g," ")
      .trim();
    const replacements=[
      [/^timestamp$/i,"Timestamp"],
      [/e-?mail\s+address/i,"Email"],
      [/mobile\s+(?:phone\s+)?number/i,"Mobile"],
      [/phone\s+number/i,"Phone"],
      [/contact\s+number/i,"Contact"],
      [/full\s+name/i,"Name"],
      [/date\s+of\s+birth/i,"DOB"],
      [/available\s+(?:sports|sport|dates|days|time)/i,"Availability"],
      [/availability\s+for/i,"Availability"],
      [/team\s+name/i,"Team"],
      [/player\s+name/i,"Player"],
      [/transaction\s+code/i,"Transaction Code"]
    ];
    replacements.forEach(([pattern,value])=>{label=label.replace(pattern,value);});
    return label||String(header||"Column "+(index+1));
  }
  function captainNominationColumnIndex(){
    return formResponseHeaders.findIndex(header=>{
      const h=String(header||"").toLowerCase();
      return (h.includes("nomination for")&&h.includes("nominate as a player")) ||
        (h.includes("captain")&&/(nomination|nominate|interested|volunteer)/.test(h));
    });
  }
  function formResponseNameColumnIndex(){
    const headers=formResponseHeaders.map(header=>String(header||"").trim().toLowerCase());
    const preferred=["name","full name","player name","participant name","applicant name","your name","your full name"];
    for(const wanted of preferred){
      const index=headers.findIndex(header=>header.replace(/[?:]+$/g,"").trim()===wanted);
      if(index>=0)return index;
    }
    return headers.findIndex(header=>
      /\b(?:full|player|participant|applicant)\s+name\b|\byour\s+name\b/.test(header)
    );
  }
  function sortFormResponseRows(rows){
    const nameColumn=formResponseNameColumnIndex();
    if(nameColumn<0)return rows;
    return rows.map((row,index)=>({row,index,name:String(row[nameColumn]??"").trim()}))
      .sort((a,b)=>{
        if(!a.name&&!b.name)return a.index-b.index;
        if(!a.name)return 1;
        if(!b.name)return -1;
        return a.name.localeCompare(b.name,undefined,{sensitivity:"base",numeric:true})||a.index-b.index;
      })
      .map(item=>item.row);
  }
  function filteredFormResponseRows(){
    const choice=captainNominationFilter?.value||"";
    const column=captainNominationColumnIndex();
    const filtered=!choice||column<0?formResponseRows.slice():formResponseRows.filter(row=>{
      const value=String(row[column]??"").trim().toLowerCase();
      if(choice==="captain")return /\bcaptain\b/.test(value.replace(/vice\s*captain/g,""));
      if(choice==="vice-captain")return /vice\s*captain/.test(value);
      if(choice==="player")return value==="";
      return true;
    });
    return sortFormResponseRows(filtered);
  }
  function renderFormResponses(){
    const isPhotoColumn=header=>/photo|picture|image/i.test(String(header||""));
    const column=captainNominationColumnIndex();
    if(captainNominationFilterWrap)captainNominationFilterWrap.classList.toggle("hidden",column<0);
    formResponsesHead.innerHTML="<tr>"+formResponseHeaders.map((h,i)=>"<th"+(isPhotoColumn(h)?' class="form-response-photo-column"':"")+">"+esc(shortFormHeader(h,i))+"</th>").join("")+"</tr>";
    const visibleRows=filteredFormResponseRows();
    formResponsesBody.innerHTML=visibleRows.length
      ?visibleRows.map(row=>"<tr>"+formResponseHeaders.map((header,i)=>"<td"+(isPhotoColumn(header)?' class="form-response-photo-column"':"")+">"+esc(row[i]??"")+"</td>").join("")+"</tr>").join("")
      :'<tr><td colspan="'+Math.max(1,formResponseHeaders.length)+'">No form responses match the selected filter.</td></tr>';
    formResponsesCount.textContent="Showing "+visibleRows.length+" of "+formResponseRows.length+" form responses";
  }
  function applyFormResponsesData(data){
    formResponseHeaders=Array.isArray(data.headers)?data.headers.map(String):[];
    formResponseRows=Array.isArray(data.rows)?data.rows:[];
    // Rename columns Q and V in this imported view only; the Google Sheet is untouched.
    if(formResponseHeaders.length>16)formResponseHeaders[16]="Whatspp";
    if(formResponseHeaders.length>21)formResponseHeaders[21]="Availability";
    renderFormResponses();
    formResponsesMessage.classList.add("hidden");
    formResponsesCard.classList.remove("hidden");
    formResponsesLoaded=true;
  }
  async function syncFormResponses(){
    if(formResponsesLoading)return;
    if(!canView())return;
    formResponsesLoading=true;
    try{
      const result=await live("formresponses",SRGFAuth.token());
      if(result.ok===false)throw new Error(result.error||"Could not load Form Responses 1.");
      if(!Array.isArray(result.headers)||!Array.isArray(result.rows))throw new Error("Invalid Form Responses response.");
      const data={headers:result.headers.map(String),rows:result.rows};
      writeCaptainCache(FORM_RESPONSES_CACHE_KEY,data);
      applyFormResponsesData(data);
      setStatus("LIVE · Google Sheet");
      clearTimeout(formResponsesSyncTimer);
    }catch(e){
      if(formResponsesLoaded){
        formResponsesMessage.classList.add("hidden");
        setStatus("CACHE · retrying Google Sheet");
      }else{
        formResponsesMessage.classList.remove("hidden");
        formResponsesMessage.textContent="Could not load Form Responses 1: "+(e.message||String(e));
        setStatus("Could not load Form Responses",true);
      }
      scheduleFormResponsesSync(SYNC_RETRY_MS);
    }finally{formResponsesLoading=false;}
  }
  async function loadFormResponses(){
    if(formResponsesLoading)return;
    if(!canView()){
      formResponsesMessage.classList.remove("hidden");
      formResponsesMessage.textContent="Captain/Special/Admin login required.";
      formResponsesCard.classList.add("hidden");
      return;
    }
    const cached=readCaptainCache(FORM_RESPONSES_CACHE_KEY);
    if(cached&&Array.isArray(cached.headers)&&Array.isArray(cached.rows)){
      applyFormResponsesData(cached);
      setStatus("CACHE · syncing Google Sheet");
    }else{
      formResponsesMessage.classList.remove("hidden");
      formResponsesMessage.textContent="Loading Form Responses 1…";
      formResponsesCard.classList.add("hidden");
    }
    await syncFormResponses();
  }

  function canView(){return SRGFAuth.canViewCaptains();}
  function showDenied(){
    clearTimeout(directorySyncTimer);
    clearTimeout(formResponsesSyncTimer);
    card.classList.add("hidden");
    formResponsesCard.classList.add("hidden");
    formResponsesMessage.classList.remove("hidden");
    formResponsesMessage.textContent="Captain/Admin login required.";
    message.classList.remove("hidden");
    message.innerHTML='Please sign in with an account assigned the <strong>CAPTAIN</strong>, <strong>SPECIAL</strong> or <strong>ADMIN</strong> role.';
    setStatus("Captain/Special/Admin login required",true);
  }
  function renderFilteredRows(){
    const team=teamFilter.value;
    const filtered=players.filter(p=>{
      const teamName=String(p.teamName||"").trim();
      const playerName=String(p.playerName||"").trim();
      return (!team||teamName===team)&&(!selectedPlayer||playerName===selectedPlayer);
    });
    body.innerHTML=filtered.length?filtered.map(p=>'<tr><td>'+esc(p.teamName||"")+'</td><td>'+esc(p.playerName||"")+'</td><td>'+esc(p.mobile||"")+'</td></tr>').join(""):'<tr><td colspan="3">No players match the selected filters.</td></tr>';
    filterCount.textContent='Showing '+filtered.length+' of '+players.length+' players';
  }
  function exportDirectoryCsv(){
    const team=teamFilter.value;
    const filtered=players.filter(p=>{
      const teamName=String(p.teamName||"").trim();
      const playerName=String(p.playerName||"").trim();
      return (!team||teamName===team)&&(!selectedPlayer||playerName===selectedPlayer);
    });
    const rows=[
      ["Team Name","Player Name","Mobile (Transaction Code)"],
      ...filtered.map(p=>[p.teamName||"",p.playerName||"",p.mobile||""])
    ];
    const csv=rows.map(row=>row.map(value=>'"'+String(value??"").replace(/"/g,'""')+'"').join(",")).join("\r\n");
    const blob=new Blob(["\uFEFF",csv],{type:"text/csv;charset=utf-8;"});
    const url=URL.createObjectURL(blob);
    const link=document.createElement("a");
    link.href=url;
    link.download="SRGF_Captain_Directory.csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }
  function exportFormResponsesCsv(){
    if(!formResponsesLoaded){
      alert("Please open the Form Responses tab and wait for the data to load.");
      return;
    }
    const rows=[formResponseHeaders.map((header,index)=>shortFormHeader(header,index)),...filteredFormResponseRows()];
    const csv=rows.map(row=>row.map(value=>'"'+String(value??"").replace(/"/g,'""')+'"').join(",")).join("\r\n");
    const blob=new Blob(["\uFEFF",csv],{type:"text/csv;charset=utf-8;"});
    const url=URL.createObjectURL(blob);
    const link=document.createElement("a");
    link.href=url;
    link.download="Form_Responses_1.csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
    setStatus("Form Responses CSV exported");
  }
  function populateTeamFilter(){
    const selected=teamFilter.value;
    const teams=[...new Set(players.map(p=>String(p.teamName||"").trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
    teamFilter.innerHTML='<option value="">All Teams</option>'+teams.map(team=>'<option value="'+esc(team)+'">'+esc(team)+'</option>').join("");
    if(teams.includes(selected))teamFilter.value=selected;
  }
  function renderPlayerOptions(){
    const query=playerSearch.value.trim().toLocaleLowerCase();
    const names=[...new Set(players.map(p=>String(p.playerName||"").trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
    const filtered=names.filter(name=>name.toLocaleLowerCase().includes(query));
    const options=[{name:"All Players",value:""},...filtered.map(name=>({name,value:name}))];
    playerOptions.innerHTML=options.length?options.map(option=>'<button type="button" role="option" aria-selected="'+(selectedPlayer===option.value)+'" class="captain-player-option'+(selectedPlayer===option.value?' active':'')+'" data-player="'+esc(option.value)+'">'+esc(option.name)+'</button>').join(""):'<div class="captain-player-no-match">No matching players</div>';
  }
  function closePlayerDropdown(){playerDropdown.classList.add("hidden");playerTrigger.setAttribute("aria-expanded","false");}
  function openPlayerDropdown(){
    playerDropdown.classList.remove("hidden");
    playerTrigger.setAttribute("aria-expanded","true");
    playerSearch.value="";
    renderPlayerOptions();
    playerSearch.focus();
  }
  function applyDirectoryData(data){
    players=Array.isArray(data.rows)?data.rows:[];
    populateTeamFilter();
    renderPlayerOptions();
    renderFilteredRows();
    message.classList.add("hidden");
    card.classList.remove("hidden");
    loaded=true;
  }
  async function syncDirectory(){
    if(loading)return;
    if(!canView())return;
    loading=true;
    try{
      const result=await live("captains",SRGFAuth.token());
      if(!Array.isArray(result.rows))throw new Error("Invalid Captain Directory response.");
      const data={rows:result.rows};
      writeCaptainCache(DIRECTORY_CACHE_KEY,data);
      applyDirectoryData(data);
      setStatus("LIVE · Google Sheet");
      clearTimeout(directorySyncTimer);
    }catch(e){
      if(loaded){
        message.classList.add("hidden");
        card.classList.remove("hidden");
        setStatus("CACHE · retrying Google Sheet");
      }else{
        message.classList.remove("hidden");
        message.textContent=(e.message||String(e))+" If you were just assigned the Captain role, check the ACCESS sheet and try again.";
        setStatus("Could not load Captain Directory",true);
      }
      scheduleDirectorySync(SYNC_RETRY_MS);
    }finally{loading=false;}
  }
  async function loadDirectory(){
    if(loading)return;
    if(!canView()){showDenied();return;}
    const cached=readCaptainCache(DIRECTORY_CACHE_KEY);
    if(cached&&Array.isArray(cached.rows)){
      applyDirectoryData(cached);
      setStatus("CACHE · syncing Google Sheet");
    }else{
      message.classList.remove("hidden");
      message.textContent="Loading player contact details…";
      card.classList.add("hidden");
    }
    await syncDirectory();
  }

  directoryTab?.addEventListener("click",()=>selectCaptainTab("directory"));
  formResponsesTab?.addEventListener("click",()=>selectCaptainTab("responses"));
  teamFilter.addEventListener("change",renderFilteredRows);
  $("captainExportBtn")?.addEventListener("click",exportDirectoryCsv);
  $("captainFormResponsesExportBtn")?.addEventListener("click",exportFormResponsesCsv);
  captainNominationFilter?.addEventListener("change",renderFormResponses);
  playerTrigger.addEventListener("click",()=>playerDropdown.classList.contains("hidden")?openPlayerDropdown():closePlayerDropdown());
  playerSearch.addEventListener("input",renderPlayerOptions);
  playerOptions.addEventListener("click",event=>{
    const option=event.target.closest("[data-player]");
    if(!option)return;
    selectedPlayer=option.dataset.player||"";
    playerSelected.textContent=selectedPlayer||"All Players";
    closePlayerDropdown();
    renderPlayerOptions();
    renderFilteredRows();
  });
  document.addEventListener("click",event=>{
    if(!$("captainPlayerFilterWrap").contains(event.target))closePlayerDropdown();
  });
  document.addEventListener("keydown",event=>{if(event.key==="Escape")closePlayerDropdown();});

  await SRGFAuth.init();
  nav("captains");
  if(canView())await loadDirectory();else showDenied();
  const authBox=$("authBox");
  if(authBox){
    new MutationObserver(()=>{
      nav("captains");
      if(canView()&&!loaded)loadDirectory();
      else if(!canView())showDenied();
    }).observe(authBox,{childList:true,subtree:true});
  }
  $("refreshBtn")?.addEventListener("click",()=>{loaded=false;loadDirectory();});
});