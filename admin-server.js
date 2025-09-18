const express = require("express");
const fs = require("fs");
const path = require("path");
const app = express();
const PORT = process.env.PORT || 3030;

const REP_ROOT = path.join(__dirname, "reports");

app.use("/screens", express.static(path.join(__dirname, "screens")));
app.use("/reports", express.static(REP_ROOT));
app.use("/", express.static(path.join(__dirname, "public")));

// Thêm middleware parse JSON
app.use(express.json());

function listDates() {
  if (!fs.existsSync(REP_ROOT)) return [];
  return fs.readdirSync(REP_ROOT).filter(d=>/^\d{8}$/.test(d)).sort();
}
function inRange(d, from, to){
  if (from && d < from) return false;
  if (to && d > to) return false;
  return true;
}

app.get("/api/dates", (req,res)=>{
  res.json(listDates().reverse());
});

app.get("/api/sites", (req,res)=>{
  const d = req.query.date;
  const p = path.join(REP_ROOT, d||"");
  if (!d || !fs.existsSync(p)) return res.json([]);
  const files = fs.readdirSync(p).filter(f=>f.endsWith(".json"));
  res.json(files.map(f=>f.replace(".json","")));
});

app.get("/api/sites-range", (req,res)=>{
  const from = req.query.from || "";
  const to = req.query.to || "";
  const dates = listDates().filter(d=>inRange(d, from, to));
  
  const uniqueSites = new Set();
  
  dates.forEach(d=>{
    const dir = path.join(REP_ROOT, d);
    if (!fs.existsSync(dir)) return;
    
    fs.readdirSync(dir)
      .filter(f => f.endsWith(".json"))
      .forEach(f => {
        const siteName = f.replace(".json","");
        uniqueSites.add(siteName);
      });
  });

  res.json(Array.from(uniqueSites).sort());
});

app.get("/api/report", (req,res)=>{
  const {date, site} = req.query;
  const file = path.join(REP_ROOT, date||"", `${site}.json`);
  if (!date || !site || !fs.existsSync(file)) return res.status(404).json({error:"not found"});
  res.type("json").send(fs.readFileSync(file,"utf8"));
});

app.get("/api/report-range", (req,res)=>{
  const { from="", to="", site="" } = req.query;
  const dates = listDates().filter(d=>inRange(d, from, to));
  const bySite = {};
  dates.forEach(d=>{
    const dir = path.join(REP_ROOT, d);
    if (!fs.existsSync(dir)) return;
    fs.readdirSync(dir).filter(f=>f.endsWith(".json")).forEach(f=>{
      const s = f.replace(".json","");
      const j = JSON.parse(fs.readFileSync(path.join(dir,f),"utf8"));
      bySite[s] ||= { url: j.url, items: [], summary: {PASS:0,WARN:0,FAIL:0}, runAt: j.runAt || null };
      ["PASS","WARN","FAIL"].forEach(k=> bySite[s].summary[k]+= (j.summary?.[k]||0));
      (j.items||[]).forEach(it=> bySite[s].items.push({ ...it, date: d }));
    });
  });

  if (site.toLowerCase()==="all"){
    const agg = { site:"all", url:"multiple", summary:{PASS:0,WARN:0,FAIL:0}, items:[], runAt: null };
    Object.values(bySite).forEach(s=>{
      ["PASS","WARN","FAIL"].forEach(k=> agg.summary[k]+= (s.summary?.[k]||0));
      s.items.filter(x=>x.status!=="PASS").forEach(x=> agg.items.push({ ...x, site: s.url }));
      agg.runAt = agg.runAt || s.runAt;
    });
    return res.json(agg);
  }

  if (!site) return res.status(400).json({error:"missing site"});
  if (!bySite[site]) return res.status(404).json({error:"not found"});
  res.json({ site, url: bySite[site].url, summary: bySite[site].summary, items: bySite[site].items, runAt: bySite[site].runAt });
});

// Sửa lại API get zones
app.get('/api/zones', (req, res) => {
    try {
        const zonesPath = path.join(__dirname, 'zones.json');
        if (!fs.existsSync(zonesPath)) {
            return res.status(404).json({ error: "Zones file not found" });
        }
        const zones = JSON.parse(fs.readFileSync(zonesPath, 'utf8'));
        res.json(zones);
    } catch (error) {
        console.error('Error reading zones:', error);
        res.status(500).json({ error: "Failed to read zones data" });
    }
});

// Sửa lại API post zones  
app.post('/api/zones', (req, res) => {
    try {
        const zonesPath = path.join(__dirname, 'zones.json');
        fs.writeFileSync(zonesPath, JSON.stringify(req.body, null, 2));
        res.json({ success: true });
    } catch (error) {
        console.error('Error saving zones:', error);
        res.status(500).json({ error: "Failed to save zones data" });
    }
});

app.listen(PORT, ()=>console.log(`Admin: http://localhost:${PORT}`));
