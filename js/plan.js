document.addEventListener("DOMContentLoaded",async()=>{
  "use strict";
  const $=id=>document.getElementById(id);
  const esc=s=>String(s??"").replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[m]));
  const first=(row,names)=>{
    for(const name of names)if(row?.[name]!==undefined&&row[name]!==null&&String(row[name]).trim()!=="")return String(row[name]).trim();
    return "";
  };
  await SRGFAuth.init();
  SRGF.nav("plan");
  if(!(SRGFAuth.canAccessPlan?.()||SRGFAuth.canAuction())){
    $("planAccess").classList.remove("hidden");
    $("planAccess").innerHTML="<h2>Admin access required</h2><p>Only an Admin account can access the Plan page. Please log in with the authorized Admin account.</p>";
    SRGF.setStatus("Admin login required",true);
    return;
  }
  $("planContent").classList.remove("hidden");
  SRGF.setStatus("Admin · Temporary planning only");
  const teamList=[],playersByTeam=new Map();
  const PLAN_CACHE_KEY="SRGF_PLAN_MATCHING_CACHE_V1";
  let matches=[];
  let fixtureRows=[];
  let teamAssignments={};
  const teamSelectedPlayerNames={};
  let sportTierOptions=[];
  const normalizeTeamRows=rows=>(Array.isArray(rows)?rows:[]).map(r=>({id:first(r,["Team ID"]),name:first(r,["Team Name"])||first(r,["Team ID"])})).filter(t=>t.id);
  const normalizePlayers=rows=>(Array.isArray(rows)?rows:[]).filter(r=>first(r,["Player ID","Name"])).map((r,i)=>({
    id:first(r,["Player ID"])||("P"+(i+1)),name:first(r,["Name"]),category:first(r,["Preferred Category","Category"]),raw:r,active:String(first(r,["Active"])||"TRUE").toUpperCase()!=="FALSE"
  }));
  function normalizeAuction(rows){return (Array.isArray(rows)?rows:[]).filter(r=>first(r,["Player ID","Player Name"])).map(r=>({
    playerId:first(r,["Player ID"]),player:first(r,["Player Name"]),teamId:first(r,["Team ID"])
  }));}
  function rowValue(row,headers,names){
    const wanted=names.map(n=>n.toLowerCase().replace(/[^a-z0-9]/g,""));
    const index=headers.findIndex(h=>wanted.includes(String(h).toLowerCase().replace(/[^a-z0-9]/g,"")));
    return index<0?"":String(row[index]??"").trim();
  }
  function teamIdFor(value){
    const raw=String(value||"").trim();
    if(!raw)return "";
    const found=teamList.find(t=>t.id.toLowerCase()===raw.toLowerCase()||t.name.toLowerCase()===raw.toLowerCase());
    return found?.id||"";
  }
  function playerTeamFor(name){
    const key=String(name||"").trim().toLowerCase();
    if(!key)return "";
    for(const [teamId,list] of playersByTeam){
      if(list.some(p=>p.name.trim().toLowerCase()===key||p.id.trim().toLowerCase()===key))return teamId;
    }
    return "";
  }
  function fixtureMatchRows(data){
    const raw=data?.fixtures??[];
    let headers=Array.isArray(data?.fixturesHeaders)?data.fixturesHeaders.map(String):[];
    let rows=[];
    if(Array.isArray(raw)&&raw.length&&Array.isArray(raw[0])) rows=raw.map(r=>r.slice());
    else if(Array.isArray(raw)&&raw.length){
      headers=Object.keys(raw[0]||{});
      rows=raw.map(r=>headers.map(h=>r?.[h]??""));
    }else if(raw&&typeof raw==="object"&&Array.isArray(raw.rows)){
      headers=Array.isArray(raw.headers)?raw.headers.map(String):headers;
      rows=raw.rows.map(r=>Array.isArray(r)?r.slice():headers.map(h=>r?.[h]??""));
    }
    return rows.map((row,index)=>{
      const match=rowValue(row,headers,["Match","Fixture"]);
      const parts=match.split(/\s+(?:vs|v)\.?\s+/i);
      let a=teamIdFor(parts[0]),b=teamIdFor(parts[1]);
      const teamA=rowValue(row,headers,["Team 1","Team1","Team A","TeamA"]);
      const teamB=rowValue(row,headers,["Team 2","Team2","Team B","TeamB"]);
      a=a||teamIdFor(teamA);b=b||teamIdFor(teamB);
      const playerAName=rowValue(row,headers,["Player 1","Player1","Player 1 Name","Player1Name"]);
      const playerBName=rowValue(row,headers,["Player 2","Player2","Player 2 Name","Player2Name"]);
      a=a||playerTeamFor(playerAName);b=b||playerTeamFor(playerBName);
      if(!a||!b||a===b)return null;
      const date=rowValue(row,headers,["Date","Match Date","Fixture Date"]);
      const sport=rowValue(row,headers,["Sport"]);
      const tier=rowValue(row,headers,["Tier"]);
      const label=[match||(`${a} vs ${b}`),date,sport,tier].filter(Boolean).join(" · ");
      return {id:String(index)+"|"+a+"|"+b, a,b,label,sport,tier,playerA:"",playerB:"",outcome:"",points:""};
    }).filter(Boolean);
  }
  function loadPlanCache(){
    try{
      const saved=JSON.parse(localStorage.getItem(PLAN_CACHE_KEY)||"{}");
      if(!saved||typeof saved!=="object")return;
      if(saved.teamAssignments&&typeof saved.teamAssignments==="object")teamAssignments=saved.teamAssignments;
      else if(saved.playerAssignments&&typeof saved.playerAssignments==="object"){
        teamAssignments={};
        for(const [teamId,list] of playersByTeam)teamAssignments[teamId]=list.filter(p=>saved.playerAssignments[p.id]).map(p=>({playerId:p.id,sportTierKey:saved.playerAssignments[p.id]}));
      }
      const byId=new Map((Array.isArray(saved.matches)?saved.matches:[]).map(m=>[String(m.id),m]));
      matches=matches.map(m=>{
        const old=byId.get(m.id);
        if(!old||old.a!==m.a||old.b!==m.b)return m;
        return {...m,outcome:old.outcome||"",points:old.points??""};
      });
    }catch(_){}
  }
  function savePlanCache(){
    try{localStorage.setItem(PLAN_CACHE_KEY,JSON.stringify({matches,teamAssignments,savedAt:Date.now()}));}catch(_){}
  }
  function assignmentKey(sport,tier){return String(sport||"").trim().toLowerCase()+"||"+String(tier||"").trim().toLowerCase();}
  function buildSportTierOptions(){
    const unique=new Map();
    matches.forEach(m=>{
      const sport=String(m.sport||"").trim(),tier=String(m.tier||"").trim();
      if(!sport&&!tier)return;
      const key=assignmentKey(sport,tier);
      if(!unique.has(key))unique.set(key,{key,sport,tier,label:[sport,tier].filter(Boolean).join(" – ")});
    });
    sportTierOptions=[...unique.values()].sort((a,b)=>{const ar=/^racketlon$/i.test(a.sport.trim())?0:1,br=/^racketlon$/i.test(b.sport.trim())?0:1;return ar-br||a.sport.localeCompare(b.sport,undefined,{numeric:true,sensitivity:"base"})||a.tier.localeCompare(b.tier,undefined,{numeric:true,sensitivity:"base"});});
  }
  function teamAssignmentsFor(teamId){
    if(!Array.isArray(teamAssignments[teamId]))teamAssignments[teamId]=[];
    return teamAssignments[teamId];
  }
  function playerDetail(player){
    const raw=player?.raw||{};
    const levelFields=[
      ["Table Tennis","Table Tennis Level"],
      ["Lawn Tennis","Lawn Tennis Level"],
      ["Pickle Ball","Pickle Ball Level"],
      ["Badminton","Badminton Level"]
    ];
    const levels=levelFields.map(([sport,field])=>({sport,level:first(raw,[field])||"—"}));
    return '<div class="plan-player-details"><div><span>Category</span><strong>'+esc(first(raw,["Preferred Category","Category"])||player.category||"—")+'</strong></div>'+
      '<div><span>P1 sport</span><strong>'+esc(playerP1Sport(player)||"—")+'</strong></div>'+
      levels.map(x=>'<div><span>'+esc(x.sport)+' level</span><strong>'+esc(x.level)+'</strong></div>').join("")+
      '</div>';
  }
  function renderPlayerDetails(card){
    const select=card.querySelector(".plan-roster-player-select");
    const player=(playersByTeam.get(card.dataset.teamId)||[]).find(p=>p.id===select.value);
    card.querySelector(".plan-player-details-wrap").innerHTML=player?playerDetail(player):'<div class="plan-roster-empty">Select a player to view category, four sport levels and P1 sport.</div>';
  }
  function playerP1Sport(player){
    const raw=player?.raw||{};
    const chart=first(raw,["Priority Chart","PriorityChart"]);
    const match=chart.match(/P1\s*:\s*([^|]+)/i);
    return match?match[1].trim():"";
  }
  function renderTierOptions(card){
    const playerSelect=card.querySelector(".plan-roster-player-select");
    const tierSelect=card.querySelector(".plan-roster-tier-select");
    const player=(playersByTeam.get(card.dataset.teamId)||[]).find(p=>p.id===playerSelect.value);
    const alreadyAssigned=new Set(teamAssignmentsFor(card.dataset.teamId).map(a=>a.sportTierKey));
    const pending=sportTierOptions.filter(option=>!alreadyAssigned.has(option.key));
    tierSelect.innerHTML='<option value="">'+(player?'Select Sport – Tier':'Select player first')+'</option>'+
      pending.map(option=>'<option value="'+esc(option.key)+'">'+esc(option.label)+'</option>').join("");
    if(player&&!pending.length)tierSelect.innerHTML='<option value="">No pending tiers available</option>';
  }
  function renderRosters(){
    $("planTeams").innerHTML=teamList.map(t=>{
      const names=playersByTeam.get(t.id)||[];
      const assigned=teamAssignmentsFor(t.id);
      const assignedIds=new Set(assigned.map(a=>String(a.playerId)));
      const available=names.filter(p=>!assignedIds.has(p.id));
      const playerOptions='<option value="">Select player</option>'+available.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name)+(p.category?' - '+esc(p.category):'')+'</option>').join("");
      const tierOptions='<option value="">Select player first</option>';
      return '<div class="plan-team" data-team-id="'+esc(t.id)+'"><h3>'+esc(t.id)+' · '+esc(t.name)+'</h3>'+
        '<div class="plan-player-details-wrap"><div class="plan-roster-empty">Select a player to view category, four sport levels and P1 sport.</div></div>'+
        '<input type="text" class="plan-player-name-copy" aria-label="Selected player name for '+esc(t.name)+'" placeholder="Selected player name (copy)" readonly value="'+esc(teamSelectedPlayerNames[t.id]||'')+'">'+
        '<div class="plan-roster-controls"><select class="plan-roster-player-select" aria-label="Player for '+esc(t.name)+'">'+playerOptions+'</select>'+
        '<select class="plan-roster-tier-select" aria-label="Sport and tier for '+esc(t.name)+'">'+tierOptions+'</select>'+
        '<button type="button" class="primary plan-roster-submit">Submit</button></div>'+
        '</div>';
    }).join("");
    $("planTeams").querySelectorAll(".plan-roster-player-select").forEach(select=>select.addEventListener("change",()=>{
      const card=select.closest(".plan-team");
      const selected=(playersByTeam.get(card.dataset.teamId)||[]).find(p=>p.id===select.value);
      teamSelectedPlayerNames[card.dataset.teamId]=selected?.name||"";
      card.querySelector(".plan-player-name-copy").value=teamSelectedPlayerNames[card.dataset.teamId];
      renderPlayerDetails(card);
      renderTierOptions(card);
    }));
    $("planTeams").querySelectorAll(".plan-roster-submit").forEach(button=>button.addEventListener("click",()=>{
      const card=button.closest(".plan-team"),teamId=card.dataset.teamId;
      const playerId=card.querySelector(".plan-roster-player-select").value;
      const tierKey=card.querySelector(".plan-roster-tier-select").value;
      if(!playerId||!tierKey){alert("Please select both a player and a Sport – Tier.");return;}
      const assigned=teamAssignmentsFor(teamId);
      if(assigned.some(a=>a.sportTierKey===tierKey)){alert("This team already has a player assigned to that Sport – Tier.");return;}
      const selectedPlayer=(playersByTeam.get(teamId)||[]).find(p=>p.id===playerId);
      teamSelectedPlayerNames[teamId]=selectedPlayer?.name||"";
      assigned.push({playerId,sportTierKey:tierKey});
      syncMatchPlayers();renderRosters();renderAssignmentsTable();renderMatches();savePlanCache();
    }));
    $("planAssignmentsTable").querySelectorAll(".plan-assignment-remove").forEach(button=>button.addEventListener("click",()=>{
      const assigned=teamAssignmentsFor(button.dataset.teamId),index=Number(button.dataset.assignmentIndex);
      if(index>=0&&index<assigned.length)assigned.splice(index,1);
      syncMatchPlayers();renderRosters();renderAssignmentsTable();renderMatches();savePlanCache();
    }));
  }
  function renderAssignmentsTable(){
    const assignedCount=teamList.reduce((count,t)=>count+teamAssignmentsFor(t.id).length,0);
    if(!assignedCount){
      $("planAssignmentsTable").innerHTML='<div class="plan-roster-empty">No players submitted yet.</div>';
      return;
    }
    const header='<thead><tr><th>Sport – Tier</th>'+teamList.map(t=>'<th>'+esc(t.name)+'</th>').join("")+'</tr></thead>';
    let previousSport=null;
    const body=sportTierOptions.map(option=>{
      const sportName=String(option.sport||"").trim();
      const startsSportGroup=previousSport!==null&&sportName!==previousSport;
      previousSport=sportName;
      const cells=teamList.map(t=>{
        const assignments=teamAssignmentsFor(t.id);
        const index=assignments.findIndex(a=>a.sportTierKey===option.key);
        if(index<0)return '<td>—</td>';
        const assignment=assignments[index];
        const player=(playersByTeam.get(t.id)||[]).find(p=>p.id===String(assignment.playerId));
        return '<td class="plan-assignment-player">'+esc(player?.name||assignment.playerId)+
          '<button type="button" class="plan-assignment-remove" data-team-id="'+esc(t.id)+'" data-assignment-index="'+index+'" aria-label="Remove '+esc(player?.name||"player")+' from '+esc(option.label)+'">×</button></td>';
      }).join("");
      return '<tr'+(startsSportGroup?' class="plan-sport-group-start"':'')+'><th scope="row">'+esc(option.label)+'</th>'+cells+'</tr>';
    }).join("");
    $("planAssignmentsTable").innerHTML='<div class="table-wrap"><table class="plan-assignment-matrix">'+header+'<tbody>'+body+'</tbody></table></div>';
    $("planAssignmentsTable").querySelectorAll(".plan-assignment-remove").forEach(button=>button.addEventListener("click",()=>{
      const assigned=teamAssignmentsFor(button.dataset.teamId),index=Number(button.dataset.assignmentIndex);
      if(index>=0&&index<assigned.length)assigned.splice(index,1);
      syncMatchPlayers();renderRosters();renderAssignmentsTable();renderMatches();savePlanCache();
    }));
  }
  function assignedPlayer(teamId,sport,tier){
    const key=assignmentKey(sport,tier),assignment=teamAssignmentsFor(teamId).find(a=>a.sportTierKey===key);
    return assignment?(playersByTeam.get(teamId)||[]).find(p=>p.id===String(assignment.playerId))||null:null;
  }
  function syncMatchPlayers(){
    matches=matches.map(m=>({...m,playerA:assignedPlayer(m.a,m.sport,m.tier)?.id||"",playerB:assignedPlayer(m.b,m.sport,m.tier)?.id||""}));
  }
  function renderMatches(){
    const selectedTeam=$("planMatchTeamFilter")?.value||"";
    const playerFilter=$("planMatchPlayerFilter")?.value||"all";
    const selectedSport=$("planMatchSportFilter")?.value||"";
    const selectedTier=$("planMatchTierFilter")?.value||"";
    const visibleMatches=matches.map((match,index)=>({match,index})).filter(({match})=>{
      const teamMatches=!selectedTeam||match.a===selectedTeam||match.b===selectedTeam;
      const assignedCount=(match.playerA?1:0)+(match.playerB?1:0);
      const playerMatches=playerFilter==="either"?assignedCount>=1:playerFilter==="both"?assignedCount===2:true;
      const sportMatches=!selectedSport||String(match.sport||"").trim()===selectedSport;
      const tierMatches=!selectedTier||String(match.tier||"").trim()===selectedTier;
      return teamMatches&&playerMatches&&sportMatches&&tierMatches;
    });
    $("planMatches").innerHTML=visibleMatches.length?visibleMatches.map(({match:m,index:i})=>{
      const a=teamList.find(t=>t.id===m.a),b=teamList.find(t=>t.id===m.b);
      return '<tr data-match-index="'+i+'"><td class="plan-match-name">'+esc(m.label||(`${m.a} vs ${m.b}`))+'</td>'+
        '<td class="plan-slot-player">'+esc((playersByTeam.get(m.a)||[]).find(p=>p.id===m.playerA)?.name||'—')+'</td>'+
        '<td class="plan-slot-player">'+esc((playersByTeam.get(m.b)||[]).find(p=>p.id===m.playerB)?.name||'—')+'</td>'+
        '<td><select class="plan-outcome" aria-label="Outcome"><option value="">Select outcome</option><option value="win"'+(m.outcome==="win"?" selected":"")+'>Win · Team A</option><option value="loss"'+(m.outcome==="loss"?" selected":"")+'>Win · Team B</option><option value="draw"'+(m.outcome==="draw"?" selected":"")+'>Draw</option></select></td>'+
        '<td><input class="plan-points" type="number" min="0" step="any" inputmode="decimal" placeholder="Points" aria-label="Points" value="'+esc(m.points)+'"></td></tr>';
    }).join(""):'<tr><td colspan="5" class="plan-empty">No matches found for the selected filters.</td></tr>';
    $("planMatches").querySelectorAll("tr[data-match-index]").forEach(tr=>{
      const index=Number(tr.dataset.matchIndex);
      tr.querySelector(".plan-outcome").addEventListener("change",e=>{matches[index].outcome=e.target.value;renderTotals();savePlanCache();});
      tr.querySelector(".plan-points").addEventListener("input",e=>{matches[index].points=e.target.value;renderTotals();savePlanCache();});
    });
  }
  function renderTotals(){
    const totals=Object.fromEntries(teamList.map(t=>[t.id,0]));
    const selectedSport=$("planTotalsSportFilter")?.value||"";
    const selectedTier=$("planTotalsTierFilter")?.value||"";
    matches.forEach(m=>{
      if(selectedSport&&String(m.sport||"").trim()!==selectedSport)return;
      if(selectedTier&&String(m.tier||"").trim()!==selectedTier)return;
      const pts=Number(m.points);
      if(!m.outcome||m.points===""||!Number.isFinite(pts)||pts<0)return;
      if(m.outcome==="win")totals[m.a]+=pts;
      else if(m.outcome==="loss")totals[m.b]+=pts;
      else if(m.outcome==="draw"){totals[m.a]+=pts/2;totals[m.b]+=pts/2;}
    });
    $("planTotals").innerHTML=teamList.map(t=>'<div class="plan-total"><span>'+esc(t.name)+'</span><strong>'+Number(totals[t.id]||0).toLocaleString("en-IN",{maximumFractionDigits:2})+'</strong></div>').join("");
  }
  $("planClearBtn").addEventListener("click",()=>{
    teamAssignments=Object.fromEntries(teamList.map(t=>[t.id,[]]));
    teamList.forEach(t=>{teamSelectedPlayerNames[t.id]="";});
    matches=matches.map(m=>({...m,playerA:"",playerB:"",outcome:"",points:""}));
    renderRosters();renderAssignmentsTable();renderMatches();renderTotals();savePlanCache();
  });
  try{
    // Read-only GET request. Deliberately bypass SRGF.live/loaders because their
    // shared data loader also maintains a browser cache.
    const url=SRGF_CONFIG.API_URL+"?action=data&t="+Date.now();
    const response=await fetch(url,{method:"GET",cache:"no-store"});
    if(!response.ok)throw new Error("Could not read live team/player data (HTTP "+response.status+").");
    const data=await response.json();
    if(!data?.ok)throw new Error(data?.error||"Live data could not be loaded.");
    const teams=normalizeTeamRows(data.teams);
    const players=normalizePlayers(data.players).filter(p=>p.active);
    const auction=normalizeAuction(data.auction);
    teamList.push(...teams);
    $("planMatchTeamFilter").innerHTML='<option value="">All Teams</option>'+teamList.map(t=>'<option value="'+esc(t.id)+'">'+esc(t.name)+'</option>').join("");
    $("planMatchTeamFilter").addEventListener("change",renderMatches);
    $("planMatchPlayerFilter").addEventListener("change",renderMatches);
    $("planMatchSportFilter").addEventListener("change",renderMatches);
    $("planMatchTierFilter").addEventListener("change",renderMatches);
    teamList.forEach(t=>playersByTeam.set(t.id,[]));
    const playerMap=new Map(players.map(p=>[p.id,p]));
    auction.forEach(a=>{
      const p=playerMap.get(a.playerId);
      if(p&&playersByTeam.has(a.teamId)&&!playersByTeam.get(a.teamId).some(x=>x.id===p.id)){
        playersByTeam.get(a.teamId).push(p);
      }
    });
    playersByTeam.forEach(list=>list.sort((a,b)=>a.name.localeCompare(b.name)));
    matches=fixtureMatchRows(data);
    if(!matches.length){
      const ids=teamList.map(t=>t.id);
      matches=ids.flatMap((a,i)=>ids.slice(i+1).map(b=>({id:a+"|"+b,a,b,label:a+" vs "+b,playerA:"",playerB:"",outcome:"",points:""})));
    }
    const sports=[...new Set(matches.map(m=>String(m.sport||"").trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true,sensitivity:"base"}));
    const tiers=[...new Set(matches.map(m=>String(m.tier||"").trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true,sensitivity:"base"}));
    const sportOptions='<option value="">All Sports</option>'+sports.map(value=>'<option value="'+esc(value)+'">'+esc(value)+'</option>').join("");
    $("planMatchSportFilter").innerHTML=sportOptions;
    $("planMatchTierFilter").innerHTML='<option value="">All Tiers</option>'+tiers.map(value=>'<option value="'+esc(value)+'">'+esc(value)+'</option>').join("");
    $("planTotalsSportFilter").innerHTML=sportOptions;
    $("planTotalsTierFilter").innerHTML='<option value="">All Tiers</option>'+tiers.map(value=>'<option value="'+esc(value)+'">'+esc(value)+'</option>').join("");
    $("planTotalsSportFilter").addEventListener("change",renderTotals);
    $("planTotalsTierFilter").addEventListener("change",renderTotals);
    buildSportTierOptions();
    loadPlanCache();
    teamList.forEach(t=>teamAssignmentsFor(t.id));
    syncMatchPlayers();
    renderRosters();renderAssignmentsTable();renderMatches();renderTotals();
    SRGF.setStatus("LIVE · Read-only · Temporary plan");
  }catch(error){
    $("planTeams").innerHTML='<div class="plan-empty">'+esc(error.message||error)+'</div>';
    $("planMatches").innerHTML='<tr><td colspan="5" class="plan-empty">Team/player data could not be loaded. Please refresh.</td></tr>';
    $("planTotals").innerHTML="";
    SRGF.setStatus("Could not load Plan data",true);
  }
});