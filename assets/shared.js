// Calculations and helpers used by more than one tool, so the same team always gets the same numbers.
// Plain functions with no page code in them. Load this before the page's own script.

function esc(s){ return String(s==null?'':s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';'); }
function uid(p){ return p+'_'+Date.now().toString(36)+Math.random().toString(36).slice(2,6); }

// ── Bank holidays and working days. Regions: england-and-wales, scotland, northern-ireland ──
// bank-holidays.json is read first. The list below is used when it cannot be, such as when a page is opened from disk.
const BH_FALLBACK = {
  "england-and-wales": [
    {date:'2025-01-01',name:"New Year's Day"},{date:'2025-04-18',name:'Good Friday'},{date:'2025-04-21',name:'Easter Monday'},
    {date:'2025-05-05',name:'Early May bank holiday'},{date:'2025-05-26',name:'Spring bank holiday'},{date:'2025-08-25',name:'Summer bank holiday'},
    {date:'2025-12-25',name:'Christmas Day'},{date:'2025-12-26',name:'Boxing Day'},
    {date:'2026-01-01',name:"New Year's Day"},{date:'2026-04-03',name:'Good Friday'},{date:'2026-04-06',name:'Easter Monday'},
    {date:'2026-05-04',name:'Early May bank holiday'},{date:'2026-05-25',name:'Spring bank holiday'},{date:'2026-08-31',name:'Summer bank holiday'},
    {date:'2026-12-25',name:'Christmas Day'},{date:'2026-12-28',name:'Boxing Day (substitute)'},
    {date:'2027-01-01',name:"New Year's Day"},{date:'2027-03-26',name:'Good Friday'},{date:'2027-03-29',name:'Easter Monday'},
    {date:'2027-05-03',name:'Early May bank holiday'},{date:'2027-05-31',name:'Spring bank holiday'},{date:'2027-08-30',name:'Summer bank holiday'},
    {date:'2027-12-27',name:'Christmas Day (substitute)'},{date:'2027-12-28',name:'Boxing Day (substitute)'},
    {date:'2028-01-03',name:"New Year's Day (substitute)"},{date:'2028-04-14',name:'Good Friday'},{date:'2028-04-17',name:'Easter Monday'},
    {date:'2028-05-01',name:'Early May bank holiday'},{date:'2028-05-29',name:'Spring bank holiday'},{date:'2028-08-28',name:'Summer bank holiday'},
    {date:'2028-12-25',name:'Christmas Day'},{date:'2028-12-26',name:'Boxing Day'},
    {date:'2029-01-01',name:"New Year's Day"},{date:'2029-03-30',name:'Good Friday'},{date:'2029-04-02',name:'Easter Monday'},
    {date:'2029-05-07',name:'Early May bank holiday'},{date:'2029-05-28',name:'Spring bank holiday'},{date:'2029-08-27',name:'Summer bank holiday'},
    {date:'2029-12-25',name:'Christmas Day'},{date:'2029-12-26',name:'Boxing Day'},
    {date:'2030-01-01',name:"New Year's Day"},{date:'2030-04-19',name:'Good Friday'},{date:'2030-04-22',name:'Easter Monday'},
    {date:'2030-05-06',name:'Early May bank holiday'},{date:'2030-05-27',name:'Spring bank holiday'},{date:'2030-08-26',name:'Summer bank holiday'},
    {date:'2030-12-25',name:'Christmas Day'},{date:'2030-12-26',name:'Boxing Day'},
  ],
};
const REGION_LABELS = {
  'england-and-wales':'England & Wales',
  'scotland':'Scotland',
  'northern-ireland':'Northern Ireland',
};
const DEFAULT_REGION = 'england-and-wales';

// Loaded holiday data: { region: { 'YYYY-MM-DD': 'Name', ... } }
let BH_DATA = null;
let BH_SOURCE = 'fallback';

async function loadBankHolidays() {
  // Try the bundled/served JSON first
  try {
    const res = await fetch('bank-holidays.json', { cache:'no-store' });
    if (res.ok) {
      const json = await res.json();
      const divisions = json.divisions || json; // support both shapes
      BH_DATA = {};
      for (const region of Object.keys(divisions)) {
        const events = Array.isArray(divisions[region]) ? divisions[region] : (divisions[region].events || []);
        BH_DATA[region] = {};
        events.forEach(e => { BH_DATA[region][e.date] = e.title || e.name; });
      }
      BH_SOURCE = 'gov.uk file';
      return;
    }
  } catch (e) { /* fall through to fallback */ }
  // Fallback: England & Wales only
  BH_DATA = {};
  for (const region of Object.keys(BH_FALLBACK)) {
    BH_DATA[region] = {};
    BH_FALLBACK[region].forEach(e => { BH_DATA[region][e.date] = e.name; });
  }
  BH_SOURCE = 'built-in (England & Wales only)';
}

function regionAvailable(region) {
  return BH_DATA && BH_DATA[region] && Object.keys(BH_DATA[region]).length > 0;
}

// Returns array of {date,name} bank holidays that fall on the team's
// WORKING days within the sprint (region-aware).
function getBankHolsInSprint(startDateStr, sprintWorkingDays, region) {
  if (!startDateStr || !BH_DATA) return [];
  const reg = regionAvailable(region) ? region : DEFAULT_REGION;
  const bhSet = BH_DATA[reg] || {};
  const dates = workingDatesInSprint(startDateStr, sprintWorkingDays);
  const result = [];
  dates.forEach(ds => { if (bhSet[ds]) result.push({ date: ds, name: bhSet[ds] }); });
  return result;
}

// Walk forward counting working days (Mon–Fri), return the date strings.
function workingDatesInSprint(startDateStr, sprintWorkingDays) {
  const start = parseDateLocal(startDateStr);
  if (!start) return [];
  const out = [];
  let current = new Date(start);
  let counted = 0;
  while (counted < sprintWorkingDays) {
    const dow = current.getDay();
    if (dow !== 0 && dow !== 6) { out.push(toDateStr(current)); counted++; }
    current.setDate(current.getDate() + 1);
    if (counted > 200) break;
  }
  return out;
}

function parseDateLocal(str) {
  if (!str) return null;
  const [y,m,d] = str.split('-').map(Number);
  return new Date(y, m-1, d);
}
function toDateStr(d) {
  const y=d.getFullYear(), m=String(d.getMonth()+1).padStart(2,'0'), dd=String(d.getDate()).padStart(2,'0');
  return `${y}-${m}-${dd}`;
}
function formatBHDate(str) { return parseDateLocal(str).toLocaleDateString('en-GB',{day:'numeric',month:'short'}); }

// ── Capacity of one team in one sprint ──
function getActiveBHCount(team){
  if(!team.useBankHols || !team.startDate) return 0;
  const sprintDays=parseInt(team.sprintDays)||10;
  const detected=getBankHolsInSprint(team.startDate,sprintDays,team.region);
  const excluded=team.excludedBankHols||[];
  return detected.filter(bh=>!excluded.includes(bh.date)).length;
}
// Raw working days available to a member (before FTE), BH baked in unless overridden
function getEffectiveDays(member, teamSprintDays, bhDays){
  if(member.sprintDaysOverride!==null && member.sprintDaysOverride!==undefined) return Math.max(1,member.sprintDaysOverride);
  return Math.max(1, teamSprintDays - bhDays);
}
// Member's available days after leave AND FTE (CAP-6)
function memberAvailableDays(member, teamSprintDays, bhDays){
  const eff = getEffectiveDays(member, teamSprintDays, bhDays);
  const afterLeave = Math.max(0, eff - (member.holidays||0));
  const fte = (typeof member.fte==='number' && member.fte>0) ? member.fte : 1;
  return afterLeave * fte;
}
// Per-team capacity summary used by both the team view and the overview
function teamSummary(team){
  const bhDays=getActiveBHCount(team);
  const teamSprintDays=parseInt(team.sprintDays)||10;
  const all=[...team.dev,...team.qa];
  const totalPossible = all.reduce((s,m)=>{ const fte=(m.fte>0?m.fte:1); return s + teamSprintDays*fte; },0);
  const totalAvail = all.reduce((s,m)=> s + memberAvailableDays(m,teamSprintDays,bhDays), 0);
  const pct = totalPossible>0 ? Math.round(totalAvail/totalPossible*100) : 0;
  const velocity=parseFloat(team.velocity);
  const estPts = (!isNaN(velocity)&&velocity>0) ? Math.round(velocity*(pct/100)) : null;
  return { bhDays, teamSprintDays, members:all.length, totalPossible:Math.round(totalPossible*10)/10,
           totalAvail:Math.round(totalAvail*10)/10, pct, velocity, estPts };
}

// ── Reading plans from files and links ──
const OVERVIEW_ID = '__overview__';
const TEAM_PALETTE  = ['#00C9A7','#5B9BF5','#FF721E','#F472B6','#A78BFA','#22D17B','#FFBE45','#FB7185','#60A5FA','#34D399'];
// Plans can arrive from a file or a link someone sent, so nothing in them is trusted:
// ids are made fresh, numbers are clamped and only known fields are kept.
const num=(v,min,max,fallback)=>{ const n=parseFloat(v); return Number.isFinite(n)?Math.min(max,Math.max(min,n)):fallback; };
const text=(v,max)=>(v==null?'':String(v)).slice(0,max);
function cleanMember(m){
  return { id:uid('m'), name:text(m&&m.name,80)||'Unnamed', holidays:num(m&&m.holidays,0,60,0),
    sprintDaysOverride:(m&&m.sprintDaysOverride!=null)?num(m.sprintDaysOverride,1,60,null):null, fte:num(m&&m.fte,0.05,1,1) };
}
function cleanPlan(p){
  const ids={};
  const teams=(Array.isArray(p.teams)?p.teams:[]).slice(0,60).map((t,i)=>{
    const id=uid('t'); if(t&&t.id) ids[t.id]=id;
    return { id, name:text(t.name,80)||'Team', color:/^#[0-9a-f]{6}$/i.test(t.color)?t.color:TEAM_PALETTE[i%TEAM_PALETTE.length],
      sprintDays:Math.round(num(t.sprintDays,1,60,10)), velocity:num(t.velocity,0,100000,''), goal:text(t.goal,300), notes:text(t.notes,4000),
      startDate:/^\d{4}-\d{2}-\d{2}$/.test(t.startDate)?t.startDate:'', useBankHols:t.useBankHols!==false,
      region:Object.keys(REGION_LABELS).includes(t.region)?t.region:DEFAULT_REGION,
      excludedBankHols:(Array.isArray(t.excludedBankHols)?t.excludedBankHols:[]).filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(d)),
      dev:(Array.isArray(t.dev)?t.dev:[]).slice(0,200).map(cleanMember), qa:(Array.isArray(t.qa)?t.qa:[]).slice(0,200).map(cleanMember) };
  });
  const active=p.activeTeamId===OVERVIEW_ID?OVERVIEW_ID:(ids[p.activeTeamId]||(teams[0]?teams[0].id:null));
  return { sprintName:text(p.sprintName,120), teams, activeTeamId:active };
}

// ── Packing a plan into a link ──
const toB64=b=>{ let t=''; b.forEach(x=>t+=String.fromCharCode(x)); return btoa(t).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''); };
const fromB64=t=>Uint8Array.from(atob(t.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
async function squeeze(bytes,Stream){ return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new Stream('deflate-raw'))).arrayBuffer()); }

// ── CSV files ──
// Reads CSV text into rows. Copes with a leading BOM, quoted commas and line breaks, and ; tab or | as the separator.
function readCsv(text){
  if(text.charCodeAt(0)===0xFEFF) text=text.slice(1);
  const top=text.slice(0,text.indexOf('\n')>0?text.indexOf('\n'):2000);
  const sep=[',',';','\t','|'].map(c=>[c,top.split(c).length]).sort((a,b)=>b[1]-a[1])[0][0];
  const rows=[]; let cur='',quoted=false,cells=[];
  const endRow=()=>{ cells.push(cur.trim()); cur=''; if(cells.some(c=>c!=='')) rows.push(cells); cells=[]; };
  for(let i=0;i<text.length;i++){
    const ch=text[i],next=text[i+1];
    if(quoted){ if(ch==='"'&&next==='"'){ cur+='"'; i++; } else if(ch==='"') quoted=false; else cur+=ch; }
    else if(ch==='"') quoted=true;
    else if(ch===sep){ cells.push(cur.trim()); cur=''; }
    else if(ch==='\n'||(ch==='\r'&&next==='\n')){ if(ch==='\r') i++; endRow(); }
    else cur+=ch;
  }
  if(cur||cells.length) endRow();
  return rows;
}
