const express = require('express');
const cors = require('cors');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const app = express();
app.use(cors());
app.use(express.json());

// Serve frontend static files
app.use(express.static(path.join(__dirname, 'frontend')));

const dbFile = path.join(__dirname, 'data.sqlite');
const db = new sqlite3.Database(dbFile);

// init tables
db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS people (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS expenses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    payer_id INTEGER,
    amount REAL,
    description TEXT,
    date TEXT,
    FOREIGN KEY(payer_id) REFERENCES people(id)
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS expense_shares (
    expense_id INTEGER,
    person_id INTEGER,
    share REAL,
    FOREIGN KEY(expense_id) REFERENCES expenses(id),
    FOREIGN KEY(person_id) REFERENCES people(id)
  )`);
});

// --- API ---
// Add person
app.post('/api/people', (req, res) => {
  const { name } = req.body;
  if(!name) return res.status(400).json({error: 'name required'});
  db.run(`INSERT INTO people (name) VALUES (?)`, [name], function(err){
    if(err) return res.status(500).json({error: err.message});
    res.json({id: this.lastID, name});
  });
});

// List people
app.get('/api/people', (req,res) => {
  db.all(`SELECT * FROM people ORDER BY id`, [], (err, rows) => {
    if(err) return res.status(500).json({error: err.message});
    res.json(rows);
  });
});

// Add expense (with shares array of {person_id, share})
app.post('/api/expenses', (req, res) => {
  const { payer_id, amount, description, date, shares } = req.body;
  if(!payer_id || amount==null || !shares || !Array.isArray(shares)) {
    return res.status(400).json({error: 'payer_id, amount and shares[] required'});
  }
  db.run(`INSERT INTO expenses (payer_id, amount, description, date) VALUES (?,?,?,?)`,
    [payer_id, amount, description||'', date||new Date().toISOString()],
    function(err){
      if(err) return res.status(500).json({error: err.message});
      const expenseId = this.lastID;
      const stmt = db.prepare(`INSERT INTO expense_shares (expense_id, person_id, share) VALUES (?,?,?)`);
      shares.forEach(s => stmt.run(expenseId, s.person_id, s.share));
      stmt.finalize(err2 => {
        if(err2) return res.status(500).json({error: err2.message});
        res.json({id: expenseId});
      });
    });
});

// List expenses with joins
app.get('/api/expenses', (req,res) => {
  db.all(`SELECT e.id, e.payer_id, e.amount, e.description, e.date, p.name as payer_name
          FROM expenses e LEFT JOIN people p ON e.payer_id = p.id ORDER BY e.id DESC`, [], (err, rows) => {
    if(err) return res.status(500).json({error: err.message});
    const tasks = rows.map(r => new Promise((resolve, reject) => {
      db.all(`SELECT person_id, share FROM expense_shares WHERE expense_id = ?`, [r.id], (err2, shares) => {
        if(err2) reject(err2);
        else {
          r.shares = shares;
          resolve(r);
        }
      });
    }));
    Promise.all(tasks).then(results => res.json(results)).catch(e => res.status(500).json({error: e.message}));
  });
});

// Summary: who owes who (naive settlement)
app.get('/api/summary', (req,res) => {
  db.all(`SELECT id, name FROM people`, [], (err, people) => {
    if(err) return res.status(500).json({error: err.message});
    const map = {};
    people.forEach(p => map[p.id] = {id:p.id, name:p.name, paid:0, owed:0});
    db.all(`SELECT e.id, e.payer_id, e.amount FROM expenses e`, [], (err2, expenses) => {
      if(err2) return res.status(500).json({error: err2.message});
      const tasks = expenses.map(exp => new Promise((resolve,reject) => {
        db.all(`SELECT person_id, share FROM expense_shares WHERE expense_id = ?`, [exp.id], (err3, shares) => {
          if(err3) reject(err3);
          else {
            if(map[exp.payer_id]) map[exp.payer_id].paid += exp.amount;
            shares.forEach(s => {
              if(map[s.person_id]) map[s.person_id].owed += s.share;
            });
            resolve();
          }
        });
      }));
      Promise.all(tasks).then(() => {
        const summary = Object.values(map).map(p => ({...p, net: Math.round((p.paid - p.owed)*100)/100}));
        res.json({people: summary});
      }).catch(e => res.status(500).json({error: e.message}));
    });
  });
});

// fallback to serve index for client-side routing
app.get('*', (req,res) => {
  res.sendFile(path.join(__dirname, 'frontend', 'index.html'));
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, ()=> console.log('Server running on', PORT));
