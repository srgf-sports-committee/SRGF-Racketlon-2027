document.addEventListener("DOMContentLoaded",async()=>{
  const $=SRGF.$,esc=SRGF.esc;
  await SRGFAuth.init();
  SRGF.nav("playerProfile");
  let players=[],teams=[],auction=[],profiles=[];
  const first=(row,names)=>{
    for(const name of names)if(row?.[name]!==undefined&&row[name]!==null&&String(row[name]).trim()!=="")return String(row[name]).trim();
    return "";
  };
  const norm=s=>String(s||"").trim().toLowerCase();
  const normalizePlayers=rows=>(Array.isArray(rows)?rows:[]).filter(r=>first(r,["Name"])).map((r,i)=>({
    id:first(r,["Player ID"])||("P"+String(i+1).padStart(3,"0")),
    name:first(r,["Name"]),flat:first(r,["Flat"]),category:first(r,["Preferred Category"]),
    badminton:first(r,["Badminton Level"]),tt:first(r,["Table Tennis Level"]),
    tennis:first(r,["Lawn Tennis Level"]),pickle:first(r,["Pickle Ball Level"]),
    priority:first(r,["Priority Chart"]),
    image:first(r,["Photo","Photo URL","Image URL","Profile Photo","Player Photo","Image","Profile Image","Picture","Photo Link","Image Link"])
  }));
  const normalizeTeams=rows=>(Array.isArray(rows)?rows:[]).map(r=>({
    id:first(r,["Team ID"]),name:first(r,["Team Name"])||first(r,["Team ID"])
  })).filter(t=>t.id);
  const normalizeAuction=rows=>(Array.isArray(rows)?rows:[]).filter(r=>first(r,["Player ID","Player Name"])).map(r=>({
    playerId:first(r,["Player ID"]),player:first(r,["Player Name"]),
    teamId:first(r,["Team ID"]),team:first(r,["Team Name"])||first(r,["Team ID"])
  }));
  function assignmentMap(){
    const map=new Map();
    auction.forEach(sale=>{if(sale.playerId)map.set(String(sale.playerId),sale);});
    return map;
  }
  function teamFor(player){
    const sale=assignmentMap().get(String(player.id));
    if(!sale)return null;
    return teams.find(t=>String(t.id)===String(sale.teamId))||{id:sale.teamId,name:sale.team||sale.teamId};
  }
  function initials(name){return String(name||"?").trim().split(/\s+/).slice(0,2).map(x=>x[0]||"").join("").toUpperCase()||"?";}
  function priorityHtml(value){
    const parts=String(value||"").split(/\s*\|\s*/).map(x=>x.trim());
    const labels=["P1","P2","P3","P4"],colors=["#245B85","#23765B","#8A5A20","#67469A"];
    if(parts.length!==4||!parts.every((p,i)=>new RegExp("^"+labels[i]+"\\s*:","i").test(p)))return esc(value||"");
    return '<span style="display:inline-flex;flex-wrap:wrap;gap:4px">'+parts.map((p,i)=>'<span style="background:'+colors[i]+';color:#fff;border-radius:5px;padding:3px 6px;font-size:14px">'+esc(p)+'</span>').join("")+'</span>';
  }
  function photoUrl(value,id){
    let v=String(value||"").trim();
    if(v.startsWith("drive:"))return "https://drive.google.com/uc?export=view&id="+encodeURIComponent(v.slice(6));
    const m=v.match(/(?:id=|\/d\/|file\/d\/)([A-Za-z0-9_-]{20,})/);
    if(m)return "https://drive.google.com/uc?export=view&id="+encodeURIComponent(m[1]);
    if(/^[A-Za-z0-9_-]{25,}$/.test(v))return "https://drive.google.com/uc?export=view&id="+encodeURIComponent(v);
    return v||("assets/player-photos/"+encodeURIComponent(id)+".jpg");
  }
  function renderDetails(){
    const id=$("profilePlayerSelect").value,p=players.find(x=>String(x.id)===String(id)),box=$("profilePlayerDetails");
    if(!p){box.className="player-details-empty";box.textContent="Select a player to view player details.";$("currentTeamLabel").textContent="Select a player to view the current team.";return;}
    const team=teamFor(p);
    $("currentTeamLabel").textContent=team?.name||"Not assigned to a team";
    const src=photoUrl(p.image,p.id);
    box.className="player-details";
    box.innerHTML='<div class="player-photo-column"><div class="player-photo-wrap"><img id="profileSelectedPhoto" class="player-photo" src="'+esc(src)+'" alt="'+esc(p.name)+'"><div class="player-photo-placeholder" style="display:none">'+esc(initials(p.name))+'</div><button type="button" class="profile-photo-zoom" data-photo-src="'+esc(src)+'" data-photo-name="'+esc(p.name)+'" style="display:none;margin-top:8px;background:#245b85;color:#fff;border:0;border-radius:7px;padding:7px 12px;cursor:pointer">🔍 Zoom</button></div></div><div><div class="player-name" style="display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:12px"><span>'+esc(p.name)+(p.flat?' - '+esc(p.flat):'')+'</span><span style="margin-left:auto;text-align:right;font-weight:700">'+priorityHtml(p.priority)+'</span></div><div class="player-info"><div class="player-info-item"><label>Player ID</label><strong>'+esc(p.id)+'</strong></div><div class="player-info-item"><label>Category</label><strong>'+esc(p.category||"—")+'</strong></div><div class="player-info-item"><label>Badminton</label><strong>'+esc(p.badminton||"—")+'</strong></div><div class="player-info-item"><label>Table Tennis</label><strong>'+esc(p.tt||"—")+'</strong></div><div class="player-info-item"><label>Lawn Tennis</label><strong>'+esc(p.tennis||"—")+'</strong></div><div class="player-info-item"><label>Pickleball</label><strong>'+esc(p.pickle||"—")+'</strong></div></div></div>';
    const photo=box.querySelector("#profileSelectedPhoto"),zoom=box.querySelector(".profile-photo-zoom");
    photo.addEventListener("load",()=>{zoom.style.display="inline-flex";});
    photo.addEventListener("error",()=>{if(!photo.dataset.fallback){photo.dataset.fallback="1";photo.src="assets/player-photos/"+encodeURIComponent(p.id)+".jpg";}else{photo.style.display="none";photo.nextElementSibling.style.display="flex";zoom.style.display="none";}});

  }
  function playerOptions(q){
    const filter=$("teamFilter").value,x=String(q||"").trim().toLowerCase();
    const assigned=assignmentMap();
    const available=players.filter(p=>!filter||(assigned.has(String(p.id))&&String(assigned.get(String(p.id)).teamId)===String(filter)));
    const matches=x?available.filter(p=>[p.name,p.id,p.category].some(v=>String(v||"").toLowerCase().includes(x))):available;
    const selected=String($("profilePlayerSelect").value||"");
    $("profilePlayerDropdownOptions").innerHTML=matches.length?matches.sort((a,b)=>a.name.localeCompare(b.name)).map(p=>'<button type="button" class="player-dropdown-option'+(String(p.id)===selected?" active":"")+'" data-player-id="'+esc(p.id)+'" role="option">'+esc(p.name)+' <span style="color:var(--muted)">— '+esc(p.category||"")+'</span></button>').join(""):'<div class="player-dropdown-empty">'+(x?"No matching players":"No players available")+"</div>";
    document.querySelectorAll("#profilePlayerDropdownOptions .player-dropdown-option").forEach(b=>b.addEventListener("click",()=>{
      $("profilePlayerSelect").value=b.dataset.playerId;
      $("profilePlayerDropdownSearch").value="";
      $("profilePlayerDropdown").classList.add("hidden");
      $("profilePlayerSelectDisplay").setAttribute("aria-expanded","false");
      const p=players.find(x=>String(x.id)===String(b.dataset.playerId));
      $("profilePlayerSelectDisplay").textContent=p?p.name+" — "+(p.category||""):"Select Player";
      $("profilePlayerSelect").dispatchEvent(new Event("change",{bubbles:true}));
    }));
  }
  function renderPlayers(){
    const old=$("profilePlayerSelect").value;
    const assigned=assignmentMap(),filter=$("teamFilter").value;
    const filtered=players.filter(p=>!filter||(assigned.has(String(p.id))&&String(assigned.get(String(p.id)).teamId)===String(filter)));
    $("profilePlayerSelect").innerHTML='<option value="">Select Player</option>'+filtered.sort((a,b)=>a.name.localeCompare(b.name)).map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name)+'</option>').join("");
    if(filtered.some(p=>String(p.id)===String(old)))$("profilePlayerSelect").value=old;
    const selected=players.find(p=>String(p.id)===String($("profilePlayerSelect").value));
    $("profilePlayerSelectDisplay").textContent=selected?selected.name+" — "+(selected.category||""):"Select Player";
    playerOptions($("profilePlayerDropdownSearch").value);
    renderDetails();
  }
  function renderTeams(){
    const old=$("teamFilter").value;
    $("teamFilter").innerHTML='<option value="">All Teams</option>'+teams.map(t=>'<option value="'+esc(t.id)+'">'+esc(t.name)+'</option>').join("");
    if(teams.some(t=>String(t.id)===String(old)))$("teamFilter").value=old;
    renderPlayers();
  }
  async function load(){
    $("refreshBtn").disabled=true;
    try{
      const [data,profileData]=await Promise.all([
        SRGF.live("data"),
        fetch("data/player-profiles.json?v="+Date.now(),{cache:"no-store"}).then(r=>r.ok?r.json():null).catch(()=>null)
      ]);
      players=normalizePlayers(data.players);
      teams=normalizeTeams(data.teams);
      auction=normalizeAuction(data.auction);
      profiles=Array.isArray(profileData?.players)?profileData.players:[];
      const pmap=new Map(profiles.map(p=>[String(p.id),p]));
      players=players.map(p=>{
        const backup=pmap.get(String(p.id))||{};
        return {...p,image:String(backup.image||p.image||""),priority:p.priority||backup.priorityChart||""};
      });
      renderTeams();
      SRGF.setStatus("LIVE · Google Sheets · "+new Date().toLocaleTimeString());
    }catch(e){
      SRGF.setStatus("Could not load Player Profile: "+(e.message||e),true);
      $("profilePlayerDetails").textContent="Player data could not be loaded. Please refresh.";
    }finally{$("refreshBtn").disabled=false;}
  }
  document.addEventListener("click",e=>{
    const button=e.target.closest(".profile-photo-zoom");if(!button)return;
    const modal=document.createElement("div");modal.className="photo-modal";
    modal.style.cssText="position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.88);display:flex;flex-direction:column;align-items:center;justify-content:center;padding:24px;box-sizing:border-box";
    modal.innerHTML='<button type="button" aria-label="Close" style="position:absolute;top:18px;right:22px;background:transparent;border:0;color:#fff;font-size:36px;cursor:pointer">×</button><img src="'+esc(button.dataset.photoSrc||"")+'" alt="'+esc(button.dataset.photoName||"Player photo")+'" style="max-width:92vw;max-height:82vh;object-fit:contain;border-radius:10px"><div style="color:#fff;margin-top:12px;font-weight:700">'+esc(button.dataset.photoName||"")+'</div>';
    document.body.appendChild(modal);modal.addEventListener("click",ev=>{if(ev.target===modal||ev.target.tagName==="BUTTON")modal.remove();});
    const close=ev=>{if(ev.key==="Escape"){modal.remove();document.removeEventListener("keydown",close);}};document.addEventListener("keydown",close);
  });
  $("profilePlayerSelectDisplay").addEventListener("click",()=>{
    const open=$("profilePlayerDropdown").classList.contains("hidden");
    $("profilePlayerDropdown").classList.toggle("hidden",!open);
    $("profilePlayerSelectDisplay").setAttribute("aria-expanded",String(open));
    if(open){playerOptions($("profilePlayerDropdownSearch").value);setTimeout(()=>$("profilePlayerDropdownSearch").focus(),0);}
  });
  $("profilePlayerDropdownSearch").addEventListener("input",()=>playerOptions($("profilePlayerDropdownSearch").value));
  $("teamFilter").addEventListener("change",()=>{
    $("profilePlayerSelect").value="";
    $("profilePlayerSelectDisplay").textContent="Select Player";
    playerOptions($("profilePlayerDropdownSearch").value);
    renderPlayers();
  });
  $("profilePlayerSelect").addEventListener("change",renderDetails);
  document.addEventListener("click",e=>{
    const wrap=$("profilePlayerSelectDisplay").closest(".player-combobox");
    if(wrap&&!wrap.contains(e.target)){
      $("profilePlayerDropdown").classList.add("hidden");
      $("profilePlayerSelectDisplay").setAttribute("aria-expanded","false");
    }
  });
  $("refreshBtn").addEventListener("click",load);
  await load();
});