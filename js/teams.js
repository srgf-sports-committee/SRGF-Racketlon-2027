document.addEventListener("DOMContentLoaded", async ()=>{
  const {loadLiveFirstAll,$,esc,money,setStatus,nav}=SRGF; SRGFAuth.init(); nav("teams");
  function render(data){
    const teams=data?.teams||[], auction=data?.auction||[], players=data?.players||[];
    $("teamsBoard").innerHTML=teams.slice(0,4).map(t=>{
      const id=t["Team ID"]||t.id||"", name=t["Team Name"]||t.name||id;
      const sales=auction.filter(a=>String(a["Team ID"]||a.teamId)===String(id)).map(a=>{
        const pid=a["Player ID"]||a.playerId, p=players.find(x=>String(x["Player ID"]||x.id)===String(pid));
        const category=String(p?.["Preferred Category"]||p?.Category||p?.["Registration Type"]||p?.["Participation Type"]||"").trim();
        const priorityChart=String(p?.["Priority Chart"]||"");
        const p1Match=priorityChart.match(/(?:^|[|,;\\n])\\s*P1\\s*[:：-]\\s*([^|,;\\n]+)/i);
        const p1Sport=String(p?.["Priority 1 Sport"]||p?.["P1 Sport"]||p1Match?.[1]||"").trim();
        const isIndividual=/individual/i.test(category);
        const isRacketlon=/racketlon/i.test(category);
        const playerName=String(a["Player Name"]||a.player||p?.Name||p?.name||pid||"").trim();
        return {a,p,category,isIndividual,isRacketlon,playerName,p1Sport};
      });
      sales.sort((a,b)=>(a.isIndividual?1:a.isRacketlon?0:2)-(b.isIndividual?1:b.isRacketlon?0:2));
      const racketlon=sales.filter(x=>x.isRacketlon);
      const individual=sales.filter(x=>x.isIndividual);
      const other=sales.filter(x=>!x.isRacketlon&&!x.isIndividual);
      const renderGroup=(label,items,showSport=false)=>items.length?`<div class="team-registration-group"><div class="team-registration-heading" style="font-weight:700;margin:10px 0 4px;border-bottom:1px solid #ddd;padding-bottom:4px">${esc(label)}</div>${items.map(x=>`<div class="team-player">${esc(x.playerName)}${showSport&&x.p1Sport?` (${esc(x.p1Sport)})`:""}</div>`).join("")}</div>`:"";
      return `<div class="team-column"><div class="team-title">${esc(name)}</div>${sales.length?(renderGroup("Racketlon Registrations",racketlon)+renderGroup("Individual Registrations",individual,true)+renderGroup("Other Registrations",other)):`<div class="team-player team-empty">No players</div>`}</div>`;
    }).join("") || `<div class="notice">Waiting for data from Google Sheets…</div>`;
  }
  try{
    const d=await loadLiveFirstAll();
    window.__SRGF_LAST_DATA=d.data||{};
    render(d.data||{});
    setStatus(d.live?"LIVE · Google Sheet":"Connecting to Google Sheets…",!d.live);
    if(d.retryPromise)d.retryPromise.then(r=>{render(r.data||{});setStatus("LIVE · Google Sheet");}).catch(()=>{});
  }catch(e){setStatus("Connecting to Google Sheets…",true);}
  $("exportTeamsBtn")?.addEventListener("click",()=>{
    const d=window.__SRGF_LAST_DATA||{}; const auction=d.auction||[];
    const rows=[["Team","Player ID","Player Name","Amount"]];
    auction.forEach(a=>rows.push([a["Team Name"]||a.team||"",a["Player ID"]||a.playerId||"",a["Player Name"]||a.player||"",a.Amount||a.amount||0]));
    downloadCSV(rows,"SRGF_Racketlon_2027_Teams.csv");
  });
  window.addEventListener("srgf-live-success",e=>{window.__SRGF_LAST_DATA=e.detail.data||{};});
});
function downloadCSV(rows,name){const csv="\uFEFF"+rows.map(r=>r.map(v=>`"${String(v??"").replace(/"/g,'""')}"`).join(",")).join("\r\n");const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([csv],{type:"text/csv"}));a.download=name;a.click();}
