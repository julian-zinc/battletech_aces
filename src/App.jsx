import React, { useState, useEffect } from 'react';
import { Plus, Trash2, Cpu, RefreshCw, ChevronUp, ChevronDown, Play, Sword, Zap, User, Copy, Pencil, Check, X, Download, ShieldAlert, RotateCcw, ListChecks, Shuffle } from 'lucide-react';
import { db } from './firebase';
import { doc, getDoc, onSnapshot, setDoc } from 'firebase/firestore';
import cardManifest from './cardManifest.json';
import mechsDB from './mechsDB.json';
import specialDB from './specialDB.json';

const MECH_TYPES = [
  "None",
  "Ambusher (Infantry)",
  "Brawler",
  "Scout",
  "Scout (Hover)",
  "Skirmisher",
  "Skirmisher (JMPS)",
  "Striker",
  "Striker (Hover)",
  "Juggernaut",
  "Missile boat",
  "Sniper"
];

const DIFFICULTIES = {
  Rookie: 1.2,
  Standard: 1.0,
  Veteran: 0.9,
  Elite: 0.8,
  Legendary: 0.7
};

const CRITICAL_HIT_DEFS = [
  { key: 'engine', label: 'Engine', emoji: '💥', count: 1 },
  { key: 'fireControl', label: 'Fire Control', emoji: '⚠️', count: 4 },
  { key: 'mp', label: 'MP', emoji: '🦵', count: 4 },
  { key: 'weapons', label: 'Weapons', emoji: '🔫', count: 4 }
];

const getMechRawDisplayName = (mech) => {
  if (!mech) return '';
  if (mech.customName) return mech.customName;
  const nameToUse = mech.baseName || mech.name;
  if (mech.variantIndex > 0) {
    const letter = String.fromCharCode(64 + mech.variantIndex);
    return `${nameToUse} [${letter}]`;
  }
  return nameToUse;
};

const MechDisplayName = ({ mech }) => {
  if (!mech) return null;
  const fullText = getMechRawDisplayName(mech);
  const parts = fullText.split(/(\[[^\]]*\])/g);
  return (
    <>
      {parts.map((part, i) =>
        part.startsWith('[') && part.endsWith(']') && part.length >= 2 ? (
          <span key={i} className="mech-variant-letter">{part}</span>
        ) : (
          <React.Fragment key={i}>{part}</React.Fragment>
        )
      )}
    </>
  );
};

const SearchableMechInput = ({ value, onChange, onSelect, placeholder, className }) => {
  const [isOpen, setIsOpen] = React.useState(false);
  const containerRef = React.useRef(null);

  const filtered = React.useMemo(() => {
    if (!value) return [];
    const searchTerms = value.toLowerCase().split(/\s+/).filter(t => t.length > 0);
    return mechsDB.filter(m => {
      const nameLower = m.name.toLowerCase();
      return searchTerms.every(term => nameLower.includes(term));
    });
  }, [value]);

  React.useEffect(() => {
    const handleClickOutside = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("touchstart", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("touchstart", handleClickOutside);
    };
  }, []);

  return (
    <div className="search-container" ref={containerRef}>
      <input
        type="text"
        placeholder={placeholder}
        className={className}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setIsOpen(true);
        }}
        onFocus={() => setIsOpen(true)}
        autoComplete="off"
      />
      {isOpen && filtered.length > 0 && (
        <div className="custom-dropdown">
          {filtered.map((m, i) => (
            <div
              key={i}
              className="dropdown-item"
              onClick={() => {
                onSelect(m.name);
                setIsOpen(false);
              }}
            >
              <strong>{m.name}</strong>
              <div className="dropdown-meta">{m.role} - {m.pv} PV</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

function App() {
  const [mechs, setMechs] = useState(() => {
    try {
      const saved = localStorage.getItem('aces_mechs');
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      console.error("Error loading aces_mechs from localStorage:", e);
      return [];
    }
  });
  const [newName, setNewName] = useState(() => localStorage.getItem('aces_newName') || '');
  const [newType, setNewType] = useState(() => localStorage.getItem('aces_newType') || MECH_TYPES[0]);
  const [newOV, setNewOV] = useState(() => localStorage.getItem('aces_newOV') || '');
  const [newMove, setNewMove] = useState(() => localStorage.getItem('aces_newMove') || '');
  const [newTMM, setNewTMM] = useState(() => localStorage.getItem('aces_newTMM') || '');
  const [newDmg, setNewDmg] = useState(() => {
    try {
      const saved = localStorage.getItem('aces_newDmg');
      return saved ? JSON.parse(saved) : { S: '0', M: '0', L: '0' };
    } catch (e) {
      return { S: '0', M: '0', L: '0' };
    }
  });
  const [newAbilities, setNewAbilities] = useState(() => localStorage.getItem('aces_newAbilities') || '');
  const [newArmor, setNewArmor] = useState(() => localStorage.getItem('aces_newArmor') || '');
  const [newStructure, setNewStructure] = useState(() => localStorage.getItem('aces_newStructure') || '');
  const [newSize, setNewSize] = useState(() => localStorage.getItem('aces_newSize') || '');
  const [currentPhase, setCurrentPhase] = useState(() => {
    return localStorage.getItem('aces_currentPhase') || 'mantenimiento';
  });
  const [activeMechIndex, setActiveMechIndex] = useState(() => {
    const saved = localStorage.getItem('aces_activeMechIndex');
    return saved !== null ? parseInt(saved, 10) : 0;
  });
  const [selectedCommander, setSelectedCommander] = useState(() => {
    return localStorage.getItem('aces_selectedCommander') || "Mechwarrior Clan Jade Falcon";
  });
  const [commanderCard, setCommanderCard] = useState(() => {
    return localStorage.getItem('aces_commanderCard') || "A";
  });
  const [draggedIndex, setDraggedIndex] = useState(null);
  const [selectedAbility, setSelectedAbility] = useState(null);
  const [currentSection, setCurrentSection] = useState(() => {
    return localStorage.getItem('aces_currentSection') || (localStorage.getItem('isCampaignActive') === 'true' ? 'campana' : 'aces-ia');
  });
  const [campaignCode, setCampaignCode] = useState(localStorage.getItem('lastCampaignCode') || '');
  const [isCampaignActive, setIsCampaignActive] = useState(localStorage.getItem('isCampaignActive') === 'true');

  // Helper for loading campaign offline cache
  const getCachedCampaign = (code) => {
    if (!code) return null;
    try {
      const saved = localStorage.getItem(`aces_campaignData_${code.toLowerCase()}`);
      return saved ? JSON.parse(saved) : null;
    } catch (e) {
      return null;
    }
  };

  const initialCampaignCode = localStorage.getItem('lastCampaignCode') || '';
  const initialCachedCampaign = getCachedCampaign(initialCampaignCode);

  const [campaignMissions, setCampaignMissions] = useState(initialCachedCampaign?.missions || []);
  const [campaignMechsList, setCampaignMechsList] = useState(initialCachedCampaign?.mechs || []);
  const [campaignPilots, setCampaignPilots] = useState(initialCachedCampaign?.pilots || []);
  const [campaignKeywords, setCampaignKeywords] = useState(initialCachedCampaign?.keywords || []);
  const [campaignDifficulty, setCampaignDifficulty] = useState(initialCachedCampaign?.difficulty || 'Standard');
  const [campaignWarchest, setCampaignWarchest] = useState(initialCachedCampaign?.warchest || 0);

  const [newPilotName, setNewPilotName] = useState(() => localStorage.getItem('aces_newPilotName') || '');
  const [newKeyword, setNewKeyword] = useState(() => localStorage.getItem('aces_newKeyword') || '');
  const [newCampaignMechName, setNewCampaignMechName] = useState(() => localStorage.getItem('aces_newCampaignMechName') || '');
  const [newCampaignMechPV, setNewCampaignMechPV] = useState(() => localStorage.getItem('aces_newCampaignMechPV') || '');

  const [editingMissionId, setEditingMissionId] = useState(() => {
    const saved = localStorage.getItem('aces_editingMissionId');
    if (!saved) return null;
    if (saved === 'new') return 'new';
    const num = Number(saved);
    return isNaN(num) ? saved : num;
  });
  const [editingPilotId, setEditingPilotId] = useState(() => {
    const saved = localStorage.getItem('aces_editingPilotId');
    if (!saved) return null;
    const num = Number(saved);
    return isNaN(num) ? saved : num;
  });

  const [deletionPrompt, setDeletionPrompt] = useState(null); // { type, id, name }
  const [editingMechId, setEditingMechId] = useState(null);
  const [editingMechName, setEditingMechName] = useState('');
  const [useHexMove, setUseHexMove] = useState(() => localStorage.getItem('aces_useHexMove') === 'true');
  const [isAiEnabled, setIsAiEnabled] = useState(() => localStorage.getItem('aces_isAiEnabled') !== 'false');
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importCampaignCode, setImportCampaignCode] = useState('');
  const [importCampaignMechs, setImportCampaignMechs] = useState([]);
  const [selectedImportIds, setSelectedImportIds] = useState([]);
  const [isLoadingImportCampaign, setIsLoadingImportCampaign] = useState(false);
  const [importCampaignError, setImportCampaignError] = useState('');
  const [importHasLoaded, setImportHasLoaded] = useState(false);
  const [importBudget, setImportBudget] = useState('');
  const [importSortMode, setImportSortMode] = useState('pv');
  const [editingCampaignMechId, setEditingCampaignMechId] = useState(null);
  const [editingCampaignMechPV, setEditingCampaignMechPV] = useState('');
  const [damageDrafts, setDamageDrafts] = useState(() => {
    try {
      const saved = localStorage.getItem('aces_damageDrafts');
      return saved ? JSON.parse(saved) : {};
    } catch (e) {
      return {};
    }
  });
  const [isApplyDamageConfirmOpen, setIsApplyDamageConfirmOpen] = useState(false);
  const [isDamageChangesModalOpen, setIsDamageChangesModalOpen] = useState(false);

  // Sync ACES IA state to localStorage
  useEffect(() => {
    localStorage.setItem('aces_mechs', JSON.stringify(mechs));
  }, [mechs]);

  useEffect(() => {
    localStorage.setItem('aces_useHexMove', useHexMove.toString());
  }, [useHexMove]);

  useEffect(() => {
    localStorage.setItem('aces_isAiEnabled', isAiEnabled.toString());
    if (!isAiEnabled && currentPhase !== 'mantenimiento') {
      setCurrentPhase('mantenimiento');
    }
  }, [isAiEnabled, currentPhase]);

  useEffect(() => {
    localStorage.setItem('aces_damageDrafts', JSON.stringify(damageDrafts));
  }, [damageDrafts]);

  useEffect(() => {
    localStorage.setItem('aces_currentPhase', currentPhase);
  }, [currentPhase]);

  useEffect(() => {
    localStorage.setItem('aces_activeMechIndex', activeMechIndex.toString());
  }, [activeMechIndex]);

  useEffect(() => {
    localStorage.setItem('aces_selectedCommander', selectedCommander);
  }, [selectedCommander]);

  useEffect(() => {
    localStorage.setItem('aces_commanderCard', commanderCard);
  }, [commanderCard]);

  useEffect(() => {
    localStorage.setItem('aces_currentSection', currentSection);
  }, [currentSection]);

  useEffect(() => {
    localStorage.setItem('aces_newName', newName);
  }, [newName]);

  useEffect(() => {
    localStorage.setItem('aces_newType', newType);
  }, [newType]);

  useEffect(() => {
    localStorage.setItem('aces_newOV', newOV);
  }, [newOV]);

  useEffect(() => {
    localStorage.setItem('aces_newMove', newMove);
  }, [newMove]);

  useEffect(() => {
    localStorage.setItem('aces_newTMM', newTMM);
  }, [newTMM]);

  useEffect(() => {
    localStorage.setItem('aces_newDmg', JSON.stringify(newDmg));
  }, [newDmg]);

  useEffect(() => {
    localStorage.setItem('aces_newAbilities', newAbilities);
  }, [newAbilities]);

  useEffect(() => {
    localStorage.setItem('aces_newArmor', newArmor);
  }, [newArmor]);

  useEffect(() => {
    localStorage.setItem('aces_newStructure', newStructure);
  }, [newStructure]);

  useEffect(() => {
    localStorage.setItem('aces_newSize', newSize);
  }, [newSize]);

  useEffect(() => {
    localStorage.setItem('aces_newStructure', newStructure);
  }, [newStructure]);

  useEffect(() => {
    localStorage.setItem('aces_newCampaignMechName', newCampaignMechName);
  }, [newCampaignMechName]);

  useEffect(() => {
    localStorage.setItem('aces_newCampaignMechPV', newCampaignMechPV);
  }, [newCampaignMechPV]);

  useEffect(() => {
    localStorage.setItem('aces_newPilotName', newPilotName);
  }, [newPilotName]);

  useEffect(() => {
    localStorage.setItem('aces_newKeyword', newKeyword);
  }, [newKeyword]);

  useEffect(() => {
    if (editingMissionId !== null) {
      localStorage.setItem('aces_editingMissionId', String(editingMissionId));
    } else {
      localStorage.removeItem('aces_editingMissionId');
    }
  }, [editingMissionId]);

  useEffect(() => {
    if (editingPilotId !== null) {
      localStorage.setItem('aces_editingPilotId', String(editingPilotId));
    } else {
      localStorage.removeItem('aces_editingPilotId');
    }
  }, [editingPilotId]);

  // Campaign Form States
  const emptyMission = {
    number: '',
    name: '',
    date: new Date().toISOString().split('T')[0],
    won: false,
    details: '',
    income: { main: '', other: '', multiplier: 1 },
    expenses: {
      recon: '', waypoints: '',
      rearming: '', rearmingUnits: '',
      injured: '', injuredCount: '',
      destroyed: '', destroyedSize: '',
      incapacitated: '', incapacitatedSize: '',
      structure: '', structureSize: '',
      armor: '', armorSize: ''
    },
    pilotMaxEarnings: 150,
    pilotAssignments: {},
    mvpPilotId: null,
    balance: 0
  };

  const [newMission, setNewMission] = useState(() => {
    try {
      const saved = localStorage.getItem('aces_newMission');
      return saved ? JSON.parse(saved) : emptyMission;
    } catch (e) {
      return emptyMission;
    }
  });

  useEffect(() => {
    localStorage.setItem('aces_newMission', JSON.stringify(newMission));
  }, [newMission]);

  const evaluateFormula = (val) => {
    if (val === undefined || val === null || val === '') return 0;
    if (typeof val === 'number') return val;
    let clean = val.toString().replace(/,/g, '.').replace(/[^0-9.+-/]/g, '');
    if (!clean) return 0;
    try {
      const result = new Function(`"use strict"; return (${clean})`)();
      return isFinite(result) ? result : 0;
    } catch (e) {
      return parseFloat(clean) || 0;
    }
  };

  const calculateBalance = (m) => {
    if (!m || !m.income || !m.expenses) return 0;
    if (!m.won) return 0;
    const totalIncome = ((evaluateFormula(m.income.main)) + (evaluateFormula(m.income.other))) * (evaluateFormula(m.income.multiplier));
    const expenseFields = ['recon', 'waypoints', 'rearming', 'injured', 'destroyed', 'incapacitated', 'structure', 'armor'];
    const totalExpenses = expenseFields.reduce((sum, key) => sum + evaluateFormula(m.expenses[key]), 0);
    return Math.round((totalIncome - totalExpenses) * 100) / 100;
  };

  const getPilotSPDistribution = (m, pilotsList) => {
    const totalPool = calculateBalance(m);
    if (!m?.won) return { distribution: {}, warchest: 0 };

    if (totalPool <= 0) {
      const distribution = {};
      if (m.mvpPilotId) distribution[m.mvpPilotId] = 20;
      return { distribution, warchest: totalPool };
    }

    const alivePilots = pilotsList.filter(p => p.alive);
    const maxP = evaluateFormula(m.pilotMaxEarnings) || 0;

    // Distribution logic: equal share until individual caps
    // Caps: assigned = maxP, unassigned = maxP / 2
    let remainingPool = totalPool;
    const distribution = {};
    const pilotsWithCaps = alivePilots.map(p => ({
      id: p.id,
      cap: (m.pilotAssignments?.[p.id] === 'unassigned') ? maxP / 2 : maxP
    }));

    // Iterative distribution to be simple and "equitativa"
    // We could do it in one pass:
    // Sort caps (though here we only have 2 cap values)
    // Actually, simpler logic:
    // If Pool >= Sum(Caps), everyone gets Cap, remainder goes to Warchest

    // If Pool < TotalCap, distribute equally
    // While there is pool and pilots not at cap
    let activePilots = [...pilotsWithCaps];
    while (remainingPool > 0.01 && activePilots.length > 0) {
      let share = remainingPool / activePilots.length;
      let nextActivePilots = [];
      let distributedInThisPass = 0;

      activePilots.forEach(p => {
        let current = distribution[p.id] || 0;
        let canTake = p.cap - current;
        if (canTake > 0) {
          let taking = Math.min(share, canTake);
          distribution[p.id] = current + taking;
          distributedInThisPass += taking;
          if (distribution[p.id] < p.cap) {
            nextActivePilots.push(p);
          }
        }
      });

      remainingPool -= distributedInThisPass;
      if (distributedInThisPass < 0.01) break; // Avoid infinite loop with tiny floats
      activePilots = nextActivePilots;
    }

    // Round and floor values
    Object.keys(distribution).forEach(id => {
      distribution[id] = Math.floor(distribution[id]);
    });

    const totalDistributed = Object.values(distribution).reduce((a, b) => a + b, 0);
    const warchest = Math.round((totalPool - totalDistributed) * 100) / 100;

    if (m.mvpPilotId) {
      distribution[m.mvpPilotId] = (distribution[m.mvpPilotId] || 0) + 20;
    }

    return { distribution, warchest };
  };

  // Sync with Firestore & cache to localStorage
  useEffect(() => {
    if (isCampaignActive && campaignCode) {
      const unsub = onSnapshot(doc(db, "campaigns", campaignCode.toLowerCase()), (docSnap) => {
        if (docSnap.exists()) {
          const data = docSnap.data();
          setCampaignMissions(data.missions || []);
          setCampaignMechsList(data.mechs || []);
          setCampaignPilots(data.pilots || []);
          setCampaignKeywords(data.keywords || []);
          setCampaignDifficulty(data.difficulty || 'Standard');
          setCampaignWarchest(data.warchest || 0);
          try {
            localStorage.setItem(`aces_campaignData_${campaignCode.toLowerCase()}`, JSON.stringify(data));
          } catch (e) {
            console.error("Error updating campaign cache in localStorage:", e);
          }
        } else {
          // Initialize empty campaign if it doesn't exist
          setDoc(doc(db, "campaigns", campaignCode.toLowerCase()), {
            missions: [],
            mechs: [],
            pilots: [],
            keywords: [],
            difficulty: 'Standard',
            warchest: 0
          });
        }
      }, (error) => {
        console.error("[Firebase] Error en listener:", error);
      });
      return () => unsub();
    }
  }, [isCampaignActive, campaignCode]);

  const syncToFirebase = async (updates) => {
    if (!isCampaignActive || !campaignCode) return;
    const docRef = doc(db, "campaigns", campaignCode.toLowerCase());
    try {
      await setDoc(docRef, updates, { merge: true });
    } catch (error) {
      console.error("[Firebase] Firestore sync error:", error);
    }
  };

  const calculateSingleTMM = (moveStr) => {
    if (!moveStr) return 0;
    const cleanStr = moveStr.toString().toLowerCase();
    if (cleanStr.includes('a')) return 0;
    const num = parseInt(cleanStr) || 0;
    if (num >= 36) return 5;
    if (num >= 20 && num <= 35) return 4;
    if (num >= 14 && num <= 19) return 3;
    if (num >= 10 && num <= 13) return 2;
    if (num >= 6 && num <= 9) return 1;
    return 0;
  };

  const calculateTMM = (moveValue) => {
    if (!moveValue) return 0;
    const moveStr = moveValue.toString();
    if (moveStr.includes('/')) {
      const parts = moveStr.split('/');
      const tmmParts = parts.map(p => calculateSingleTMM(p));
      if (tmmParts[0] === tmmParts[1]) return tmmParts[0];
      return parts.map((p, idx) => (
        p.toLowerCase().includes('j') ? `${tmmParts[idx]}j` : `${tmmParts[idx]}`
      )).join('/');
    }
    return calculateSingleTMM(moveStr);
  };

  const calculateAdjustedMove = (moveStr, heat, mpHits = 0) => {
    if (!moveStr) return moveStr;
    const heatLevel = parseInt(heat) || 0;
    const mpPenaltyCount = Math.max(0, parseInt(mpHits, 10) || 0);
    if (heatLevel === 0 && mpPenaltyCount === 0) return moveStr;

    const heatPenalty = heatLevel * 2;
    const parts = moveStr.toString().split('/');
    const adjustedParts = parts.map(part => {
      const match = part.match(/^(\d+)(.*)$/);
      if (!match) return part;
      const baseNum = parseInt(match[1], 10);
      const suffix = match[2];
      if (baseNum === 0) return part;
      const minMove = Math.min(baseNum, 2);
      let num = baseNum;
      for (let i = 0; i < mpPenaltyCount; i++) {
        num = Math.max(minMove, Math.ceil(num / 2));
      }
      if (!suffix.toLowerCase().includes('j')) {
        num = Math.max(minMove, num - heatPenalty);
      }
      return `${num}${suffix}`;
    });
    return adjustedParts.join('/');
  };

  const getCriticalHits = (mech) => {
    const crits = mech?.criticalHits || {};
    return CRITICAL_HIT_DEFS.reduce((acc, def) => {
      const raw = Array.isArray(crits[def.key]) ? crits[def.key] : [];
      acc[def.key] = Array.from({ length: def.count }, (_, idx) => Boolean(raw[idx]));
      return acc;
    }, {});
  };

  const getCriticalCounts = (mech) => {
    const crits = getCriticalHits(mech);
    return {
      engine: crits.engine.filter(Boolean).length,
      fireControl: crits.fireControl.filter(Boolean).length,
      mp: crits.mp.filter(Boolean).length,
      weapons: crits.weapons.filter(Boolean).length
    };
  };

  const adjustDamageValue = (rawVal, weaponsHits) => {
    const baseStr = (rawVal ?? '0').toString().trim();
    if (weaponsHits <= 0) return baseStr || '0';
    if (baseStr === '0*' || baseStr === '0' || baseStr === '-' || baseStr === '') {
      return baseStr === '-' ? '-' : '0';
    }
    const parsed = parseInt(baseStr, 10);
    if (Number.isNaN(parsed)) return baseStr;
    return String(Math.max(0, parsed - weaponsHits));
  };

  const formatMoveDisplay = (moveStr, inHex, baseMoveStr = moveStr) => {
    if (moveStr === null || moveStr === undefined || moveStr === '') return '-';
    const parts = moveStr.toString().split('/');
    const baseParts = (baseMoveStr ?? moveStr).toString().split('/');

    if (inHex) {
      const hexParts = parts.map((part, idx) => {
        const match = part.match(/^(\d+)(.*)$/);
        if (!match) return part;
        const num = parseInt(match[1], 10);
        const suffix = match[2];
        const baseMatch = (baseParts[idx] || '').match(/^(\d+)/);
        const baseNum = baseMatch ? parseInt(baseMatch[1], 10) : num;
        const hexVal = (num === 0 && baseNum === 0) ? 0 : Math.max(1, Math.ceil(num / 2));
        return `${hexVal}${suffix}`;
      });
      return `${hexParts.join('/')} hex.`;
    }

    const inchParts = parts.map(part => {
      const match = part.match(/^(\d+)(.*)$/);
      if (!match) return part;
      return `${match[1]}"${match[2]}`;
    });
    return inchParts.join('/');
  };

  const handleMoveChange = (val) => {
    setNewMove(val);
    setNewTMM(calculateTMM(val));
  };

  const getMechSize = (mech) => {
    const parsed = parseInt(mech?.size, 10);
    if (!Number.isNaN(parsed)) return Math.max(0, parsed);
    const dbEntry = mechsDB.find(m => m.name === (mech?.baseName || mech?.name));
    const fallback = parseInt(dbEntry?.size, 10);
    return Number.isNaN(fallback) ? 0 : Math.max(0, fallback);
  };

  const getMechVital = (mech, field) => {
    const val = mech?.[field];
    if (val && typeof val === 'object') {
      const parsedMax = parseInt(val.max, 10);
      const max = Number.isNaN(parsedMax) ? 0 : Math.max(0, parsedMax);
      const parsedCurr = parseInt(val.current, 10);
      const current = Number.isNaN(parsedCurr) ? max : Math.min(max, Math.max(0, parsedCurr));
      return { current, max };
    }
    const dbEntry = mechsDB.find(m => m.name === (mech?.baseName || mech?.name));
    const parsedFallback = parseInt(dbEntry?.[field], 10);
    const fallbackMax = Number.isNaN(parsedFallback) ? 0 : Math.max(0, parsedFallback);
    return { current: fallbackMax, max: fallbackMax };
  };

  const resolveMechTypeFromDB = (found) => {
    if (!found) return MECH_TYPES[0];
    const roleLower = (found.role || '').toLowerCase();
    const moveLower = (found.move || '').toLowerCase();

    let targetRole = roleLower;
    if ((roleLower === 'scout' || roleLower === 'striker') && moveLower.includes('h')) {
      targetRole = `${roleLower} (hover)`;
    } else if (roleLower === 'skirmisher' && moveLower.includes('j')) {
      targetRole = 'skirmisher (jmps)';
    }

    return (
      MECH_TYPES.find(t => t.toLowerCase() === targetRole) ||
      MECH_TYPES.find(t => t.toLowerCase().startsWith(targetRole)) ||
      MECH_TYPES[0]
    );
  };

  const appendMechToRoster = (roster, spec, uniqueOffset = 0) => {
    const cleanName = spec.name.trim();
    const updatedMechs = [...roster];
    const existing = updatedMechs.filter(m => (m.baseName || m.name) === cleanName);

    let variantIndex = 0;
    if (existing.length > 0) {
      const maxVariant = Math.max(...existing.map(m => m.variantIndex || 0), 0);
      if (maxVariant === 0) {
        const firstIndex = updatedMechs.findIndex(m => (m.baseName || m.name) === cleanName);
        if (firstIndex !== -1) {
          updatedMechs[firstIndex] = { ...updatedMechs[firstIndex], variantIndex: 1, baseName: cleanName };
        }
        variantIndex = 2;
      } else {
        variantIndex = maxVariant + 1;
      }
    }

    const parsedArmor = parseInt(spec.armor, 10);
    const maxArmor = Number.isNaN(parsedArmor) ? 0 : Math.max(0, parsedArmor);
    const parsedStructure = parseInt(spec.structure, 10);
    const maxStructure = Number.isNaN(parsedStructure) ? 0 : Math.max(0, parsedStructure);
    const parsedSize = parseInt(spec.size, 10);
    const sizeVal = Number.isNaN(parsedSize) ? 0 : Math.max(0, parsedSize);

    updatedMechs.push({
      id: Date.now() + uniqueOffset + Math.random(),
      name: cleanName,
      baseName: cleanName,
      variantIndex,
      type: spec.type || MECH_TYPES[0],
      ov: parseInt(spec.ov, 10) || 0,
      heat: 0,
      move: spec.move || '',
      tmm: spec.tmm === '' || spec.tmm === undefined
        ? 0
        : (/^\d+$/.test(String(spec.tmm)) ? parseInt(spec.tmm, 10) : spec.tmm),
      size: sizeVal,
      skill: spec.skill !== undefined ? String(spec.skill) : '4',
      damage: spec.damage ? { ...spec.damage } : { S: '0', M: '0', L: '0' },
      armor: { current: maxArmor, max: maxArmor },
      structure: { current: maxStructure, max: maxStructure },
      criticalHits: {
        engine: [false],
        fireControl: [false, false, false, false],
        mp: [false, false, false, false],
        weapons: [false, false, false, false]
      },
      abilities: spec.abilities || '',
      currentCard: null
    });

    return updatedMechs;
  };

  const addMech = (e) => {
    e.preventDefault();
    const cleanName = newName.trim();
    if (!cleanName) return;

    const updatedMechs = appendMechToRoster(mechs, {
      name: cleanName,
      type: newType,
      ov: newOV,
      move: newMove,
      tmm: newTMM,
      size: newSize,
      damage: newDmg,
      armor: newArmor,
      structure: newStructure,
      abilities: newAbilities
    });

    setMechs(updatedMechs);
    setNewName('');
    setNewOV('');
    setNewMove('');
    setNewTMM('');
    setNewDmg({ S: '0', M: '0', L: '0' });
    setNewArmor('');
    setNewStructure('');
    setNewSize('');
    setNewAbilities('');
    localStorage.removeItem('aces_newName');
    localStorage.removeItem('aces_newOV');
    localStorage.removeItem('aces_newMove');
    localStorage.removeItem('aces_newTMM');
    localStorage.removeItem('aces_newDmg');
    localStorage.removeItem('aces_newArmor');
    localStorage.removeItem('aces_newStructure');
    localStorage.removeItem('aces_newSize');
    localStorage.removeItem('aces_newAbilities');
  };

  const openImportModal = () => {
    setImportCampaignError('');
    setSelectedImportIds([]);
    if (isCampaignActive && campaignCode) {
      setImportCampaignCode(campaignCode);
      setImportCampaignMechs([...campaignMechsList]);
      setImportHasLoaded(true);
    } else {
      setImportCampaignCode('');
      setImportCampaignMechs([]);
      setImportHasLoaded(false);
    }
    setIsImportModalOpen(true);
  };

  const loadCampaignMechsForImport = async () => {
    const code = importCampaignCode.trim().toLowerCase();
    if (!code) return;

    setIsLoadingImportCampaign(true);
    setImportCampaignError('');
    setSelectedImportIds([]);

    if (isCampaignActive && campaignCode.toLowerCase() === code) {
      setImportCampaignMechs([...campaignMechsList]);
      setImportHasLoaded(true);
      setIsLoadingImportCampaign(false);
      return;
    }

    try {
      const docSnap = await getDoc(doc(db, "campaigns", code));
      if (docSnap.exists()) {
        const data = docSnap.data();
        setImportCampaignMechs(data.mechs || []);
        setImportHasLoaded(true);
      } else {
        const cached = getCachedCampaign(code);
        if (cached) {
          setImportCampaignMechs(cached.mechs || []);
          setImportHasLoaded(true);
        } else {
          setImportCampaignMechs([]);
          setImportHasLoaded(false);
          setImportCampaignError('No se encontró ninguna campaña con ese código.');
        }
      }
    } catch (error) {
      console.error("[Firebase] Error cargando campaña:", error);
      const cached = getCachedCampaign(code);
      if (cached) {
        setImportCampaignMechs(cached.mechs || []);
        setImportHasLoaded(true);
      } else {
        setImportCampaignMechs([]);
        setImportHasLoaded(false);
        setImportCampaignError('No se pudo cargar la campaña.');
      }
    } finally {
      setIsLoadingImportCampaign(false);
    }
  };

  const toggleImportSelection = (itemKey) => {
    setSelectedImportIds(prev =>
      prev.includes(itemKey) ? prev.filter(id => id !== itemKey) : [...prev, itemKey]
    );
  };

  const buildCampaignMechData = (cm) => {
    const found = mechsDB.find(m => m.name === cm.name);
    const moveVal = found?.move || '';
    const parsedArmor = parseInt(found?.armor, 10);
    const maxArmor = Number.isNaN(parsedArmor) ? 0 : Math.max(0, parsedArmor);
    const parsedStructure = parseInt(found?.structure, 10);
    const maxStructure = Number.isNaN(parsedStructure) ? 0 : Math.max(0, parsedStructure);
    const parsedSize = parseInt(found?.size, 10);
    const sizeVal = Number.isNaN(parsedSize) ? 0 : Math.max(0, parsedSize);
    const typeVal = resolveMechTypeFromDB(found);
    const tmmVal = calculateTMM(moveVal);
    const dmgVal = found?.damage || { S: '0', M: '0', L: '0' };
    const abilitiesVal = found?.abilities || '';

    return {
      mechImg: found?.imagelink || null,
      spec: {
        name: cm.name,
        type: typeVal,
        ov: found?.overheat || 0,
        move: moveVal,
        tmm: tmmVal,
        size: sizeVal,
        damage: dmgVal,
        armor: maxArmor,
        structure: maxStructure,
        abilities: abilitiesVal
      },
      previewMech: {
        id: cm.id ?? cm.name,
        name: cm.name,
        baseName: cm.name,
        type: typeVal,
        ov: found?.overheat || 0,
        heat: 0,
        move: moveVal,
        tmm: tmmVal,
        size: sizeVal,
        damage: dmgVal,
        armor: { current: maxArmor, max: maxArmor },
        structure: { current: maxStructure, max: maxStructure },
        abilities: abilitiesVal
      }
    };
  };

  const confirmImportMechs = () => {
    if (selectedImportIds.length === 0) return;

    let updatedMechs = [...mechs];
    importCampaignMechs.forEach((cm, idx) => {
      const itemKey = cm.id ?? `idx-${idx}`;
      if (!selectedImportIds.includes(itemKey)) return;

      const { spec } = buildCampaignMechData(cm);
      updatedMechs = appendMechToRoster(updatedMechs, spec, idx);
    });

    setMechs(updatedMechs);
    setImportBudget('');
    setIsImportModalOpen(false);
  };

  const copyMech = (mechToCopy) => {
    let updatedMechs = [...mechs];
    const cleanName = mechToCopy.baseName || mechToCopy.name;
    const existing = updatedMechs.filter(m => (m.baseName || m.name) === cleanName);

    let variantIndex = 0;
    if (existing.length > 0) {
      const maxVariant = Math.max(...existing.map(m => m.variantIndex || 0), 0);
      if (maxVariant === 0) {
        const firstIndex = updatedMechs.findIndex(m => (m.baseName || m.name) === cleanName);
        if (firstIndex !== -1) {
          updatedMechs[firstIndex] = { ...updatedMechs[firstIndex], variantIndex: 1, baseName: cleanName };
        }
        variantIndex = 2;
      } else {
        variantIndex = maxVariant + 1;
      }
    }

    updatedMechs.push({
      ...mechToCopy,
      id: Date.now() + Math.random(),
      baseName: cleanName,
      variantIndex,
      damage: { ...mechToCopy.damage },
      armor: { ...getMechVital(mechToCopy, 'armor') },
      structure: { ...getMechVital(mechToCopy, 'structure') },
      criticalHits: getCriticalHits(mechToCopy)
    });
    setMechs(updatedMechs);
  };

  const getDamageViewMech = (mech) => {
    const draft = damageDrafts[mech.id];
    return draft ? { ...mech, ...draft } : mech;
  };

  const applyMechEdit = (id, updater, useDraft = currentPhase === 'recibir-dano') => {
    if (useDraft) {
      const baseMech = mechs.find(m => m.id === id);
      if (!baseMech) return;
      const currentView = getDamageViewMech(baseMech);
      const updated = updater(currentView);
      setDamageDrafts(prev => ({
        ...prev,
        [id]: {
          heat: updated.heat,
          armor: updated.armor,
          structure: updated.structure,
          criticalHits: updated.criticalHits,
          customName: updated.customName,
          skill: updated.skill
        }
      }));
    } else {
      setMechs(prev => prev.map(m => (m.id === id ? updater(m) : m)));
    }
  };

  const pendingDamageChanges = React.useMemo(() => {
    const changes = [];
    for (const baseMech of mechs) {
      const draft = damageDrafts[baseMech.id];
      if (!draft) continue;
      const draftMech = { ...baseMech, ...draft };
      const diffs = [];

      const baseName = getMechRawDisplayName(baseMech);
      const draftName = getMechRawDisplayName(draftMech);
      if (baseName !== draftName) {
        diffs.push(`Nombre: ${baseName} → ${draftName}`);
      }

      const baseSkill = getMechSkill(baseMech);
      const draftSkill = getMechSkill(draftMech);
      if (baseSkill !== draftSkill) {
        diffs.push(`Skill: ${baseSkill} → ${draftSkill}`);
      }

      const baseArmor = getMechVital(baseMech, 'armor');
      const draftArmor = getMechVital(draftMech, 'armor');
      if (baseArmor.current !== draftArmor.current) {
        diffs.push(`Armadura (A): ${baseArmor.current}/${baseArmor.max} → ${draftArmor.current}/${draftArmor.max}`);
      }

      const baseStruct = getMechVital(baseMech, 'structure');
      const draftStruct = getMechVital(draftMech, 'structure');
      if (baseStruct.current !== draftStruct.current) {
        diffs.push(`Estructura (S): ${baseStruct.current}/${baseStruct.max} → ${draftStruct.current}/${draftStruct.max}`);
      }

      const baseHeat = baseMech.heat || 0;
      const draftHeat = draftMech.heat || 0;
      if (baseHeat !== draftHeat) {
        diffs.push(`Heat: ${baseHeat}/4 → ${draftHeat}/4`);
      }

      const baseCrits = getCriticalHits(baseMech);
      const draftCrits = getCriticalHits(draftMech);
      for (const def of CRITICAL_HIT_DEFS) {
        const bArr = baseCrits[def.key];
        const dArr = draftCrits[def.key];
        const changed = bArr.some((val, idx) => val !== dArr[idx]);
        if (changed) {
          const bCount = bArr.filter(Boolean).length;
          const dCount = dArr.filter(Boolean).length;
          if (bCount !== dCount) {
            diffs.push(`${def.emoji} ${def.label}: ${bCount} → ${dCount}`);
          } else {
            diffs.push(`${def.emoji} ${def.label}: casillas modificadas (${dCount})`);
          }
        }
      }

      if (diffs.length > 0) {
        changes.push({ id: baseMech.id, mech: baseMech, diffs });
      }
    }
    return changes;
  }, [mechs, damageDrafts]);

  const confirmApplyDamage = () => {
    setMechs(prev => prev.map(m => {
      const draft = damageDrafts[m.id];
      return draft ? { ...m, ...draft } : m;
    }));
    setDamageDrafts({});
    setIsApplyDamageConfirmOpen(false);
    cancelEditMechName();
  };

  const discardDamageDrafts = () => {
    setDamageDrafts({});
    cancelEditMechName();
  };

  const getMechSkill = (mech) => (
    mech?.skill !== undefined && mech?.skill !== null ? String(mech.skill) : '4'
  );

  const updateMechSkill = (id, value) => {
    applyMechEdit(id, m => ({ ...m, skill: value }));
  };

  const renderTypeAndSkillRow = (mech) => (
    <div className="mech-meta-row">
      <span className="mech-type">{mech.type}</span>
      <div className="mech-skill-group">
        <label htmlFor={`skill-${mech.id}`}>Skill</label>
        <input
          id={`skill-${mech.id}`}
          type="text"
          value={getMechSkill(mech)}
          onChange={(e) => updateMechSkill(mech.id, e.target.value)}
          className="mech-skill-input"
          autoComplete="off"
        />
      </div>
    </div>
  );

  const startEditMechName = (mech) => {
    setEditingMechId(mech.id);
    setEditingMechName(getMechRawDisplayName(mech));
  };

  const cancelEditMechName = () => {
    setEditingMechId(null);
    setEditingMechName('');
  };

  const saveMechName = (id) => {
    const trimmed = editingMechName.trim();
    if (!trimmed) {
      cancelEditMechName();
      return;
    }
    applyMechEdit(id, m => ({ ...m, customName: trimmed }));
    cancelEditMechName();
  };

  const removeMech = (id, name) => {
    setDeletionPrompt({ type: 'mech-ia', id, name });
  };

  const executeRemoveMech = (id) => {
    setMechs(mechs.filter(m => m.id !== id));
    setDamageDrafts(prev => {
      if (!prev[id]) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setDeletionPrompt(null);
  };

  const removeAllMechs = () => {
    setDeletionPrompt({ type: 'all-mechs-ia', name: 'todos los mechs añadidos' });
  };

  const executeRemoveAllMechs = () => {
    setMechs([]);
    setDamageDrafts({});
    setActiveMechIndex(0);
    setCurrentPhase('mantenimiento');
    setDeletionPrompt(null);
  };

  const adjustHeat = (id, delta) => {
    applyMechEdit(id, m => {
      let newHeat = (m.heat || 0) + delta;
      if (newHeat < 0) newHeat = 0;
      if (newHeat > 4) newHeat = 4;
      return { ...m, heat: newHeat };
    });
  };

  const adjustMechVital = (id, field, delta) => {
    applyMechEdit(id, m => {
      const { current, max } = getMechVital(m, field);
      const nextCurrent = Math.min(max, Math.max(0, current + delta));
      return {
        ...m,
        [field]: { current: nextCurrent, max }
      };
    });
  };

  const renderVitalBadge = (mech, field, label, title, showControls) => {
    const { current, max } = getMechVital(mech, field);
    const isDamaged = current < max;
    const isDepleted = max > 0 && current === 0;
    return (
      <div className="heat-control-container">
        <span
          className={`stat-badge ${isDepleted ? 'stat-depleted' : isDamaged ? 'stat-modified' : ''}`}
          title={title}
        >
          <span>
            {label}:{' '}
            <span className="vital-current" style={{ minWidth: `${String(max).length}ch` }}>
              {current}
            </span>
            /{max}
          </span>
        </span>
        {showControls && (
          <div className="heat-controls-mini">
            <button type="button" onClick={() => adjustMechVital(mech.id, field, -1)} disabled={current <= 0}>-</button>
            <button type="button" onClick={() => adjustMechVital(mech.id, field, 1)} disabled={current >= max}>+</button>
          </div>
        )}
      </div>
    );
  };

  const toggleCriticalHit = (id, key, index) => {
    applyMechEdit(id, m => {
      const crits = getCriticalHits(m);
      const updatedArr = [...crits[key]];
      updatedArr[index] = !updatedArr[index];
      return {
        ...m,
        criticalHits: {
          ...crits,
          [key]: updatedArr
        }
      };
    });
  };

  const renderHeatBadge = (mech, showControls) => {
    const isHeatModified = (mech.heat || 0) > 0;

    return (
      <div className="heat-control-container">
        <span className={`stat-badge ${isHeatModified ? 'stat-modified' : ''}`}>
          Heat: {mech.heat || 0}/4
        </span>
        {showControls && (
          <div className="heat-controls-mini">
            <button onClick={() => adjustHeat(mech.id, -1)} disabled={(mech.heat || 0) <= 0}>-</button>
            <button onClick={() => adjustHeat(mech.id, 1)} disabled={(mech.heat || 0) >= 4}>+</button>
          </div>
        )}
      </div>
    );
  };

  const renderCoreStats = (mech) => {
    const counts = getCriticalCounts(mech);
    const hasEngineCrit = counts.engine > 0;
    const hasFireControlCrit = counts.fireControl > 0;
    const hasMpCrit = counts.mp > 0;
    const hasWeaponsCrit = counts.weapons > 0;

    const heatLevel = mech.heat || 0;
    const mpOnlyMove = calculateAdjustedMove(mech.move, 0, counts.mp);
    const adjustedMove = calculateAdjustedMove(mech.move, heatLevel, counts.mp);
    const mpOnlyTmm = calculateTMM(mpOnlyMove);
    const adjustedTmm = calculateTMM(adjustedMove);
    const baseTmm = calculateTMM(mech.move);

    const mpChangedMove = (mech.move || '') !== (mpOnlyMove || '');
    const heatChangedMove = (mpOnlyMove || '') !== (adjustedMove || '');
    const isMoveModified = (mech.move || '') !== (adjustedMove || '');

    const mpChangedTmm = baseTmm !== mpOnlyTmm;
    const heatChangedTmm = mpOnlyTmm !== adjustedTmm;
    const isTmmModified = baseTmm !== adjustedTmm;

    const moveEmojis = [
      hasMpCrit && mpChangedMove ? '🦵' : '',
      heatLevel > 0 && heatChangedMove ? '🔥' : ''
    ].filter(Boolean).join(' ');

    const tmmEmojis = [
      hasMpCrit && mpChangedTmm ? '🦵' : '',
      heatLevel > 0 && heatChangedTmm ? '🔥' : ''
    ].filter(Boolean).join(' ');

    const dmgS = adjustDamageValue(mech.damage?.S, counts.weapons);
    const dmgM = adjustDamageValue(mech.damage?.M, counts.weapons);
    const dmgL = adjustDamageValue(mech.damage?.L, counts.weapons);

    const dmgEmojis = [
      hasEngineCrit ? '💥' : '',
      hasFireControlCrit ? '⚠️' : '',
      hasWeaponsCrit ? '🔫' : ''
    ].filter(Boolean).join(' ');

    const isDmgCritical = hasEngineCrit || hasFireControlCrit || hasWeaponsCrit;

    const mechSize = getMechSize(mech);

    return (
      <>
        <span className="stat-badge" title="Size (SZ)">SZ: {mechSize}</span>
        <span className="stat-badge">OV: {mech.ov || 0}</span>
        <span className={`stat-badge ${hasMpCrit ? 'stat-critical' : isMoveModified ? 'stat-modified' : ''}`}>
          {moveEmojis && <span>{moveEmojis}</span>}
          Move: {formatMoveDisplay(adjustedMove, useHexMove, mech.move)}
          {isMoveModified && (
            <span className="base-stat-hint"> ({formatMoveDisplay(mech.move, useHexMove, mech.move)})</span>
          )}
        </span>
        <span className={`stat-badge ${hasMpCrit && isTmmModified ? 'stat-critical' : isTmmModified ? 'stat-modified' : ''}`}>
          {tmmEmojis && <span>{tmmEmojis}</span>}
          TMM: {adjustedTmm ?? '-'}
          {isTmmModified && (
            <span className="base-stat-hint"> ({baseTmm})</span>
          )}
        </span>
        <span
          className={`stat-badge ${isDmgCritical ? 'stat-critical' : ''}`}
          title="Damage: Corto / Medio / Largo"
        >
          {dmgEmojis && <span>{dmgEmojis}</span>}
          DMG: {dmgS} / {dmgM} / {dmgL}
        </span>
      </>
    );
  };

  const renderCriticalMessages = (mech) => {
    const counts = getCriticalCounts(mech);
    const heatLevel = mech.heat || 0;
    const tnModifier = heatLevel + counts.fireControl * 2;

    if (counts.engine === 0 && tnModifier === 0) return null;

    const tnEmojis = [
      counts.fireControl > 0 ? '⚠️' : '',
      heatLevel > 0 ? '🔥' : ''
    ].filter(Boolean).join(' ');

    return (
      <div className="critical-warnings">
        {counts.engine > 0 && (
          <span className="critical-warning-msg">💥 +1 Heat/Firing Weapons</span>
        )}
        {tnModifier > 0 && (
          <span className="critical-warning-msg">{tnEmojis} +{tnModifier} TN to Fire</span>
        )}
      </div>
    );
  };

  const renderCriticalHits = (mech) => {
    const crits = getCriticalHits(mech);
    return (
      <div className="critical-hits-section">
        <div className="critical-hits-title">Critical Hits</div>
        <div className="critical-hits-list">
          {CRITICAL_HIT_DEFS.map(def => {
            const checks = crits[def.key];
            const activeCount = checks.filter(Boolean).length;
            return (
              <div key={def.key} className={`critical-hit-row ${activeCount > 0 ? 'has-crit' : ''}`}>
                <span className="critical-hit-label">
                  <span>{def.emoji}</span>
                  <span>{def.label}</span>
                </span>
                <div className="critical-hit-boxes">
                  {checks.map((checked, idx) => (
                    <input
                      key={idx}
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleCriticalHit(mech.id, def.key, idx)}
                      aria-label={`${def.label} ${idx + 1}`}
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const generateAllCards = (currentMechs) => {
    return currentMechs.map(m => {
      const typeImages = cardManifest[m.type] || [];
      if (typeImages.length === 0) return { ...m, currentCard: null, movInit: 0, comInit: 0 };

      let randomFile;
      const lastFileMatch = m.currentCard?.match(/\/([^/]+)$/);
      const lastFile = lastFileMatch ? lastFileMatch[1] : null;

      do {
        randomFile = typeImages[Math.floor(Math.random() * typeImages.length)];
      } while (randomFile === lastFile && typeImages.length > 1);

      const base = import.meta.env.BASE_URL.replace(/\/$/, "");
      const cardPath = `${base}/assets/${m.type}/${randomFile}`;

      const match = randomFile.match(/(\d{3})\s+(\d{3})/);
      let movInit = 0;
      let comInit = 0;
      if (match) {
        movInit = parseInt(match[1]);
        comInit = parseInt(match[2]);
      }
      return { ...m, currentCard: cardPath, movInit, comInit };
    });
  };

  const drawAiCards = () => {
    const updatedMechs = generateAllCards(mechs);
    const sorted = [...updatedMechs].sort((a, b) => (a.movInit || 0) - (b.movInit || 0));
    setMechs(sorted);
    setActiveMechIndex(0);
  };

  const startIniciativa = () => {
    cancelEditMechName();
    setCurrentPhase('iniciativa');
  };

  const startMovimiento = () => {
    setCurrentPhase('movimiento');
    setActiveMechIndex(0);
  };

  const nextMech = () => {
    if (activeMechIndex < visibleMechs.length - 1) {
      setActiveMechIndex(activeMechIndex + 1);
    }
  };

  const startCombate = () => {
    const sorted = [...mechs].sort((a, b) => {
      if (a.type === 'None' && b.type !== 'None') return -1;
      if (a.type !== 'None' && b.type === 'None') return 1;
      return (a.comInit || 0) - (b.comInit || 0);
    });
    setMechs(sorted);
    setCurrentPhase('combate');
    setActiveMechIndex(0);
  };

  const prevMech = () => {
    if (activeMechIndex > 0) {
      setActiveMechIndex(activeMechIndex - 1);
    }
  };

  const moveMech = (index, direction) => {
    const newMechs = [...mechs];
    const targetIndex = index + direction;
    if (targetIndex >= 0 && targetIndex < newMechs.length) {
      [newMechs[index], newMechs[targetIndex]] = [newMechs[targetIndex], newMechs[index]];
      setMechs(newMechs);
    }
  };

  const moveToFirst = (index) => {
    if (index === 0) return;
    const newMechs = [...mechs];
    const item = newMechs.splice(index, 1)[0];
    newMechs.unshift(item);
    setMechs(newMechs);
  };

  const moveToLast = (index) => {
    if (index === mechs.length - 1) return;
    const newMechs = [...mechs];
    const item = newMechs.splice(index, 1)[0];
    newMechs.push(item);
    setMechs(newMechs);
  };

  const onDragStart = (e, index) => {
    setDraggedIndex(index);
    e.dataTransfer.effectAllowed = "move";
  };

  const onDragOver = (e, index) => {
    e.preventDefault();
    if (draggedIndex === null || draggedIndex === index) return;
  };

  const onDrop = (e, index) => {
    e.preventDefault();
    if (draggedIndex === null || draggedIndex === index) return;

    const newMechs = [...mechs];
    const item = newMechs.splice(draggedIndex, 1)[0];
    newMechs.splice(index, 0, item);

    setMechs(newMechs);
    setDraggedIndex(null);
  };

  const findAbilityRule = (mechAbility) => {
    if (!mechAbility) return null;
    const ability = mechAbility.trim();

    // 1. Exact match
    let found = specialDB.find(s => s.abbreviation.toLowerCase() === ability.toLowerCase());
    if (found) return found;

    // 2. Prefix match
    const match = ability.match(/^([A-Za-z\-]+)/);
    if (match) {
      const prefix = match[1].toLowerCase();
      const candidates = specialDB.filter(s => s.abbreviation.toLowerCase().startsWith(prefix));

      for (let c of candidates) {
        let patternStr = c.abbreviation
          .replace(/[.#*+?^${}()|[\]\\]/g, '\\$&') // escape special characters
          .replace(/X/g, '(\\d+|-)')
          .replace(/\\#/g, '\\d+');
        const regex = new RegExp('^' + patternStr + '$', 'i');
        if (regex.test(ability)) return c;
      }
      if (candidates.length > 0) return candidates[0];
    }
    return null;
  };

  const showAbilityInfo = (abilityName) => {
    const rule = findAbilityRule(abilityName);
    if (rule) {
      setSelectedAbility({ original: abilityName, ...rule });
    } else {
      setSelectedAbility({ original: abilityName, ability: abilityName, summary: "No se encontró regla en la base de datos.", rules: "" });
    }
  };

  const renderAbilities = (mech) => {
    if (!mech.abilities) return null;
    const abilitiesList = mech.abilities.split(',').map(a => a.trim()).filter(a => a);
    if (abilitiesList.length === 0) return null;
    return (
      <div className="mech-abilities-list">
        {abilitiesList.map((ab, i) => (
          <span
            key={i}
            className="ability-tag"
            onClick={(e) => { e.stopPropagation(); showAbilityInfo(ab); }}
            title="Ver regla"
          >
            {ab}
          </span>
        ))}
      </div>
    );
  };

  const visibleMechs = (currentPhase === 'iniciativa' || currentPhase === 'movimiento')
    ? mechs.filter(m => m.type !== 'None')
    : mechs;

  const activeMech = visibleMechs[activeMechIndex];

  const addPilot = () => {
    if (!newPilotName || campaignWarchest < 150) return;
    const p = {
      id: Date.now(),
      name: newPilotName,
      sp: 150,
      alive: true
    };
    const updatedWarchest = campaignWarchest - 150;
    const updatedPilots = [...campaignPilots, p];
    syncToFirebase({
      pilots: updatedPilots,
      warchest: updatedWarchest
    });
    setNewPilotName('');
    localStorage.removeItem('aces_newPilotName');
  };

  const updatePilot = (id, updates) => {
    const updated = campaignPilots.map(p => p.id == id ? { ...p, ...updates } : p);
    syncToFirebase({ pilots: updated });
  };

  const deletePilot = (id) => {
    const pilotToDelete = campaignPilots.find(p => p.id == id);
    if (!pilotToDelete) return;

    const updatedWarchest = campaignWarchest + 150;
    const updatedPilots = campaignPilots.filter(p => p.id != id);

    syncToFirebase({
      pilots: updatedPilots,
      warchest: updatedWarchest
    });
  };

  const addKeyword = () => {
    if (!newKeyword) return;
    const updatedKeywords = [...campaignKeywords, { id: Date.now(), text: newKeyword }];
    syncToFirebase({ keywords: updatedKeywords });
    setNewKeyword('');
    localStorage.removeItem('aces_newKeyword');
  };

  const removeKeyword = (id, name) => {
    setDeletionPrompt({ type: 'keyword', id, name });
  };

  const executeRemoveKeyword = (id) => {
    const updatedKeywords = campaignKeywords.filter(k => k.id != id);
    syncToFirebase({ keywords: updatedKeywords });
    setDeletionPrompt(null);
  };

  const addCampaignMech = () => {
    if (!newCampaignMechName) return;
    const pv = parseInt(newCampaignMechPV) || 0;
    const spCost = pv * 40;
    if (campaignWarchest < spCost) return;

    const updatedMechs = [...campaignMechsList, { id: Date.now(), name: newCampaignMechName, pv: pv }];
    const updatedWarchest = campaignWarchest - spCost;

    syncToFirebase({
      mechs: updatedMechs,
      warchest: updatedWarchest
    });
    setNewCampaignMechName('');
    setNewCampaignMechPV('');
    localStorage.removeItem('aces_newCampaignMechName');
    localStorage.removeItem('aces_newCampaignMechPV');
  };

  const removeCampaignMech = (id, name) => {
    setDeletionPrompt({ type: 'mech-campaign', id, name });
  };

  const executeRemoveCampaignMech = (id) => {
    const updated = campaignMechsList.filter(m => m.id != id);
    syncToFirebase({ mechs: updated });
    setDeletionPrompt(null);
  };

  const startEditCampaignMechPV = (mech) => {
    setEditingCampaignMechId(mech.id);
    setEditingCampaignMechPV(mech.pv !== undefined ? String(mech.pv) : '0');
  };

  const cancelEditCampaignMechPV = () => {
    setEditingCampaignMechId(null);
    setEditingCampaignMechPV('');
  };

  const saveCampaignMechPV = (id) => {
    const parsedPV = parseInt(editingCampaignMechPV, 10);
    const nextPV = Number.isNaN(parsedPV) ? 0 : Math.max(0, parsedPV);
    const updated = campaignMechsList.map(m => (m.id == id ? { ...m, pv: nextPV } : m));
    syncToFirebase({ mechs: updated });
    cancelEditCampaignMechPV();
  };

  const addMission = () => {
    if (!newMission.name) return;

    // Calculate rewards to apply
    const { distribution, warchest } = getPilotSPDistribution(newMission, campaignPilots);

    // Apply to global state
    const updatedWarchest = campaignWarchest + warchest;
    const updatedPilots = campaignPilots.map(p => ({
      ...p,
      sp: (p.sp || 0) + (distribution[p.id] || 0)
    }));

    const missionToAdd = {
      ...newMission,
      id: Date.now(),
      balance: calculateBalance(newMission),
      appliedRewards: { warchest, pilots: distribution },
      pilotIds: campaignPilots.map(p => p.id)
    };

    const updatedMissions = [...campaignMissions, missionToAdd];

    syncToFirebase({
      missions: updatedMissions,
      warchest: updatedWarchest,
      pilots: updatedPilots
    });

    setNewMission(emptyMission);
    localStorage.removeItem('aces_newMission');
  };

  const updateMission = (id, updates) => {
    const updated = campaignMissions.map(m => {
      if (m.id == id) {
        const merged = { ...m, ...updates };
        return { ...merged, balance: calculateBalance(merged) };
      }
      return m;
    });
    syncToFirebase({ missions: updated });
  };

  const deleteMission = (id) => {
    const missionToDelete = campaignMissions.find(m => m.id == id);
    if (!missionToDelete) return;

    // Revert rewards
    const rewards = missionToDelete.appliedRewards || { warchest: 0, pilots: {} };
    const updatedWarchest = campaignWarchest - (rewards.warchest || 0);
    const updatedPilots = campaignPilots.map(p => ({
      ...p,
      sp: (p.sp || 0) - (rewards.pilots?.[p.id] || 0)
    }));

    const updatedMissions = campaignMissions.filter(m => m.id != id);

    syncToFirebase({
      missions: updatedMissions,
      warchest: updatedWarchest,
      pilots: updatedPilots
    });
  };

  const handleEnterCampaign = (e) => {
    e.preventDefault();
    if (campaignCode.trim()) {
      setIsCampaignActive(true);
      localStorage.setItem('lastCampaignCode', campaignCode.toLowerCase());
      localStorage.setItem('isCampaignActive', 'true');
    }
  };

  const handleExitCampaign = () => {
    setIsCampaignActive(false);
    setCampaignCode('');
    setCampaignMissions([]);
    setCampaignMechsList([]);
    setCampaignPilots([]);
    setEditingMissionId(null);
    setEditingPilotId(null);
    localStorage.removeItem('lastCampaignCode');
    localStorage.removeItem('isCampaignActive');
    localStorage.removeItem('aces_newMission');
    localStorage.removeItem('aces_editingMissionId');
    localStorage.removeItem('aces_editingPilotId');
  };

  const renderCampaignDetail = () => {
    const allAlivePilots = campaignPilots.filter(p => p.alive);
    const memorialPilots = campaignPilots.filter(p => !p.alive);
    const editingMission = editingMissionId === 'new'
      ? newMission
      : campaignMissions.find(m => m.id == editingMissionId);

    const alivePilots = (editingMission && editingMissionId !== 'new' && editingMission.pilotIds)
      ? allAlivePilots.filter(p => editingMission.pilotIds.some(id => String(id) === String(p.id)))
      : allAlivePilots;

    return (
      <>
        <div className="campaign-detail-view">
          <div className="campaign-detail-header">
            <h2>DETALLE DE CAMPAÑA</h2>
            <div className="header-campaign-actions">
              <div className="campaign-id-badge">CÓDIGO: {campaignCode.toUpperCase()}</div>
              <div className="warchest-group">
                <label>WARCHEST</label>
                <input
                  type="number"
                  className="warchest-input"
                  value={campaignWarchest}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCampaignWarchest(val);
                    syncToFirebase({ warchest: parseInt(val) || 0 });
                  }}
                />
                <span className="warchest-pv-text" style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                  ({Math.floor((parseInt(campaignWarchest) || 0) / 40)} PV<span style={{ fontSize: '0.7em' }}>s</span>)
                </span>
              </div>
              <select
                className="difficulty-select"
                value={campaignDifficulty}
                onChange={(e) => {
                  const newDiff = e.target.value;
                  setCampaignDifficulty(newDiff);
                  syncToFirebase({ difficulty: newDiff });
                }}
              >
                {Object.keys(DIFFICULTIES).map(d => (
                  <option key={d} value={d}>{d} ({Math.round(DIFFICULTIES[d] * 100)}%)</option>
                ))}
              </select>
              <button className="exit-btn" onClick={handleExitCampaign}>
                Salir
              </button>
            </div>
          </div>

          <div className="campaign-column mission-block">
            <div className="column-header">
              <h3>MISIONES</h3>
              <button className="add-btn-mini" onClick={() => {
                setNewMission({
                  ...emptyMission,
                  income: { ...emptyMission.income, multiplier: DIFFICULTIES[campaignDifficulty] }
                });
                setEditingMissionId('new');
              }}>
                <Plus size={16} /> Añadir
              </button>
            </div>

            <div className="mission-list">
              {campaignMissions.length === 0 ? (
                <p className="empty-text">No hay misiones añadidas</p>
              ) : (
                [...campaignMissions].sort((a, b) => {
                  if (a.date !== b.date) return b.date.localeCompare(a.date);
                  return b.id - a.id;
                }).map(m => (
                  <div key={m.id} className="mission-card" onClick={() => setEditingMissionId(m.id)}>
                    <div className="mission-main-info">
                      <span className="mission-number">#{m.number}</span>
                      <span className="mission-name">{m.name}</span>
                    </div>
                    <div className="mission-sub-info">
                      <span>{m.date}</span>
                      <span className={m.won ? 'victory' : 'defeat'}>{m.won ? 'Victoria' : 'Derrota'}</span>
                      <span className="balance">{m.balance >= 0 ? '+' : ''}{m.balance} SP</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="campaign-column mech-block">
            <div className="column-header">
              <h3>MECHS</h3>
              <div className="add-mech-grid">
                <div className="add-mech-inputs">
                  <SearchableMechInput
                    placeholder="Nombre..."
                    value={newCampaignMechName}
                    onChange={(val) => {
                      setNewCampaignMechName(val);
                    }}
                    onSelect={(val) => {
                      setNewCampaignMechName(val);
                      const found = mechsDB.find(m => m.name === val);
                      if (found) setNewCampaignMechPV(found.pv || '');
                    }}
                    className="full-width-input"
                  />
                  <div className="cost-inputs-row">
                    <div className="input-field-inline">
                      <label>PV</label>
                      <input
                        type="number"
                        placeholder="PV"
                        value={newCampaignMechPV}
                        onChange={(e) => setNewCampaignMechPV(e.target.value)}
                      />
                    </div>
                    <div className="input-field-inline">
                      <label>SP</label>
                      <input
                        type="number"
                        value={(parseInt(newCampaignMechPV) || 0) * 40}
                        readOnly
                        className="read-only-input"
                      />
                    </div>
                  </div>
                </div>
                <button
                  className="add-btn-tall"
                  onClick={addCampaignMech}
                  disabled={!newCampaignMechName || campaignWarchest < ((parseInt(newCampaignMechPV) || 0) * 40)}
                  title={campaignWarchest < ((parseInt(newCampaignMechPV) || 0) * 40) ? "Fondos insuficientes" : `Coste: ${(parseInt(newCampaignMechPV) || 0) * 40} SP`}
                >
                  <Plus size={20} />
                </button>
              </div>
            </div>

            <div className="mech-campaign-list">
              {campaignMechsList.length === 0 ? (
                <p className="empty-text">No hay mechs registrados</p>
              ) : (
                campaignMechsList.map(m => (
                  <div key={m.id} className="mech-campaign-card">
                    <span className="mech-name">{m.name}</span>
                    {editingCampaignMechId === m.id ? (
                      <form
                        className="mech-pv-edit-form"
                        onSubmit={(e) => {
                          e.preventDefault();
                          saveCampaignMechPV(m.id);
                        }}
                      >
                        <input
                          type="number"
                          min="0"
                          value={editingCampaignMechPV}
                          onChange={(e) => setEditingCampaignMechPV(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') cancelEditCampaignMechPV();
                          }}
                          className="mech-pv-edit-input"
                          autoFocus
                        />
                        <span className="mech-pv-suffix">PV</span>
                        <button type="submit" className="save-btn-mini" title="Guardar PV">
                          <Check size={14} />
                        </button>
                        <button type="button" className="cancel-btn-mini" onClick={cancelEditCampaignMechPV} title="Cancelar">
                          <X size={14} />
                        </button>
                      </form>
                    ) : (
                      <span className="mech-pv">{m.pv} PV</span>
                    )}
                    <div className="mech-campaign-actions">
                      <button
                        type="button"
                        className="edit-btn-mini"
                        onClick={() => startEditCampaignMechPV(m)}
                        title="Editar PV"
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        type="button"
                        className="delete-btn-mini"
                        onClick={() => removeCampaignMech(m.id, m.name)}
                        title="Eliminar Mech"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="campaign-column pilot-block">
            <div className="column-header">
              <h3>PILOTOS</h3>
              <div className="add-pilot-campaign">
                <input
                  type="text"
                  placeholder="Nombre..."
                  value={newPilotName}
                  onChange={(e) => setNewPilotName(e.target.value)}
                  autoComplete="off"
                />
                <button
                  className="add-btn-mini"
                  onClick={addPilot}
                  disabled={!newPilotName || campaignWarchest < 150}
                  title={campaignWarchest < 150 ? "Se necesitan 150 SP para reclutar" : "Coste: 150 SP"}
                >
                  <Plus size={16} />
                </button>
              </div>
            </div>

            <div className="pilot-list">
              {alivePilots.length === 0 ? (
                <p className="empty-text">No hay pilotos activos</p>
              ) : (
                alivePilots.map(p => (
                  <div key={p.id} className="pilot-card" onClick={() => setEditingPilotId(p.id)}>
                    <span className="pilot-name">{p.name}</span>
                    <span className="pilot-sp">{p.sp} SP</span>
                  </div>
                ))
              )}
            </div>

            <div className="memorial-section">
              <h4>MEMORIAL</h4>
              <div className="memorial-list">
                {memorialPilots.length === 0 ? (
                  <p className="empty-text">El memorial está vacío</p>
                ) : (
                  memorialPilots.map(p => (
                    <div key={p.id} className="pilot-card dead" onClick={() => setEditingPilotId(p.id)}>
                      <span className="pilot-name">{p.name}</span>
                      <span className="pilot-sp">{p.sp} SP</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          <div className="campaign-column keyword-block">
            <div className="column-header">
              <h3>KEYWORDS</h3>
              <div className="add-pilot-campaign">
                <input
                  type="text"
                  placeholder="Palabra..."
                  value={newKeyword}
                  onChange={(e) => setNewKeyword(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && addKeyword()}
                  autoComplete="off"
                />
                <button
                  className="add-btn-mini"
                  onClick={addKeyword}
                  disabled={!newKeyword}
                >
                  <Plus size={16} />
                </button>
              </div>
            </div>
            <div className="pilot-list" style={{ minHeight: 'auto' }}>
              {campaignKeywords.length === 0 ? (
                <p className="empty-text">No hay palabras clave</p>
              ) : (
                campaignKeywords.map(k => (
                  <div key={k.id} className="pilot-card" style={{ cursor: 'default', marginBottom: '4px' }}>
                    <div className="p-info">
                      <span className="p-name">{k.text}</span>
                    </div>
                    <button className="remove-btn" onClick={() => removeKeyword(k.id, k.text)}>
                      <Trash2 size={16} />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {editingMissionId && (
          <div className="modal-overlay" onClick={() => setEditingMissionId(null)}>
            <div className={`modal-content modal-mission-calc`} onClick={e => e.stopPropagation()}>
              <h3>{editingMissionId === 'new' ? 'Nueva Misión' : 'Misión Guardada'}</h3>

              <div className="mission-calc-layout">
                <div className="calc-main-form">
                  <div className="form-row">
                    <input type="text" placeholder="Núm" value={editingMission?.number || ''}
                      
                      autoComplete="off"
                      onChange={e => {
                        const val = e.target.value.replace(/[^0-9,./+-]/g, '');
                        editingMissionId === 'new' ? setNewMission({ ...newMission, number: val }) : updateMission(editingMissionId, { number: val });
                      }} />
                    <input type="text" placeholder="Nombre" className="flex-1" value={editingMission?.name || ''}
                      autoComplete="off"
                      onChange={e => editingMissionId === 'new' ? setNewMission({ ...newMission, name: e.target.value }) : updateMission(editingMissionId, { name: e.target.value })} />
                    <input type="date" value={editingMission?.date || ''}
                      disabled={editingMissionId !== 'new'}
                      onChange={e => editingMissionId === 'new' ? setNewMission({ ...newMission, date: e.target.value }) : updateMission(editingMissionId, { date: e.target.value })} />
                  </div>

                  <div className="calc-sections">
                    <div className="calc-group income">
                      <h4>INGRESOS (SP)</h4>
                      <label>Objetivo Principal</label>
                      <input type="text" value={editingMission?.income?.main}
                        disabled={editingMissionId !== 'new'}
                        autoComplete="off"
                        onChange={e => {
                          const val = e.target.value.replace(/[^0-9,./+-]/g, '');
                          if (editingMissionId === 'new') setNewMission({ ...newMission, income: { ...newMission.income, main: val } });
                          else updateMission(editingMissionId, { income: { ...editingMission.income, main: val } });
                        }} />
                      <label>Otros Objetivos</label>
                      <input type="text" value={editingMission?.income?.other}
                        disabled={editingMissionId !== 'new'}
                        autoComplete="off"
                        onChange={e => {
                          const val = e.target.value.replace(/[^0-9,./+-]/g, '');
                          if (editingMissionId === 'new') setNewMission({ ...newMission, income: { ...newMission.income, other: val } });
                          else updateMission(editingMissionId, { income: { ...editingMission.income, other: val } });
                        }} />
                      <label>Multiplicador Dificultad</label>
                      <input
                        type="text"
                        readOnly={true}
                        className="read-only-input"
                        value={editingMission?.income?.multiplier || 1} />

                      <div className="calc-subtotal">
                        Total Ingresos: {
                          ((evaluateFormula(editingMission?.income?.main)) +
                            (evaluateFormula(editingMission?.income?.other))) *
                          (evaluateFormula(editingMission?.income?.multiplier))
                        } SP
                      </div>
                    </div>

                    <div className="calc-group expenses">
                      <h4>GASTOS (SP)</h4>
                      <div className="expenses-grid">
                        <div>
                          <label>Recon</label>
                          <input type="text" value={editingMission?.expenses?.recon}
                            disabled={editingMissionId !== 'new'}
                            autoComplete="off"
                            onChange={e => {
                              const val = e.target.value.replace(/[^0-9,./+-]/g, '');
                              if (editingMissionId === 'new') setNewMission({ ...newMission, expenses: { ...newMission.expenses, recon: val } });
                              else updateMission(editingMissionId, { expenses: { ...editingMission.expenses, recon: val } });
                            }} />
                        </div>
                        <div>
                          <label>Waypoints</label>
                          <input type="text" value={editingMission?.expenses?.waypoints}
                            disabled={editingMissionId !== 'new'}
                            onChange={e => {
                              const val = e.target.value.replace(/[^0-9,./+-]/g, '');
                              if (editingMissionId === 'new') setNewMission({ ...newMission, expenses: { ...newMission.expenses, waypoints: val } });
                              else updateMission(editingMissionId, { expenses: { ...editingMission.expenses, waypoints: val } });
                            }} />
                        </div>
                        <div className="rearming-input-group">
                          <label>Rearming (#Units without ENE)</label>
                          <div className="rearming-input-row">
                            <input type="text" placeholder="#" className="units-input"
                              value={editingMission?.expenses?.rearmingUnits || ''}
                              disabled={editingMissionId !== 'new'}
                              onChange={e => {
                                const units = e.target.value.replace(/[^0-9,./+-]/g, '');
                                const sp = evaluateFormula(units) * 20;
                                if (editingMissionId === 'new') setNewMission({ ...newMission, expenses: { ...newMission.expenses, rearmingUnits: units, rearming: sp } });
                                else updateMission(editingMissionId, { expenses: { ...editingMission.expenses, rearmingUnits: units, rearming: sp } });
                              }} />
                            <input type="text" readOnly className="read-only-input" value={editingMission?.expenses?.rearming || 0} />
                          </div>
                        </div>
                        <div className="personal-calc-block">
                          <h5>Personal</h5>
                          <div className="injured-input-group">
                            <label>Personal Herido (#Heridos o tripulantes muertos)</label>
                            <div className="rearming-input-row">
                              <input type="text" placeholder="#" className="units-input"
                                value={editingMission?.expenses?.injuredCount || ''}
                                disabled={editingMissionId !== 'new'}
                                onChange={e => {
                                  const count = e.target.value.replace(/[^0-9,./+-]/g, '');
                                  const sp = evaluateFormula(count) * 100;
                                  if (editingMissionId === 'new') setNewMission({ ...newMission, expenses: { ...newMission.expenses, injuredCount: count, injured: sp } });
                                  else updateMission(editingMissionId, { expenses: { ...editingMission.expenses, injuredCount: count, injured: sp } });
                                }} />
                              <input type="text" readOnly className="read-only-input" value={editingMission?.expenses?.injured || 0} />
                            </div>
                          </div>
                        </div>
                        <div className="repairs-calc-block">
                          <div className="repairs-header">
                            <h5>Reparaciones</h5>
                            <span className="repairs-explanation">Size total por categoría</span>
                          </div>

                          <div className="repair-row">
                            <label>Unidades destruidas (x100)</label>
                            <div className="rearming-input-row">
                              <input type="text" placeholder="Size" className="units-input"
                                value={editingMission?.expenses?.destroyedSize || ''}
                                disabled={editingMissionId !== 'new'}
                                onChange={e => {
                                  const size = e.target.value.replace(/[^0-9,./+-]/g, '');
                                  const sp = evaluateFormula(size) * 100;
                                  if (editingMissionId === 'new') setNewMission({ ...newMission, expenses: { ...newMission.expenses, destroyedSize: size, destroyed: sp } });
                                  else updateMission(editingMissionId, { expenses: { ...editingMission.expenses, destroyedSize: size, destroyed: sp } });
                                }} />
                              <input type="text" readOnly className="read-only-input" value={editingMission?.expenses?.destroyed || 0} />
                            </div>
                          </div>

                          <div className="repair-row">
                            <label>Unidades incapacitadas (x60)</label>
                            <div className="rearming-input-row">
                              <input type="text" placeholder="Size" className="units-input"
                                value={editingMission?.expenses?.incapacitatedSize || ''}
                                disabled={editingMissionId !== 'new'}
                                onChange={e => {
                                  const size = e.target.value.replace(/[^0-9,./+-]/g, '');
                                  const sp = evaluateFormula(size) * 60;
                                  if (editingMissionId === 'new') setNewMission({ ...newMission, expenses: { ...newMission.expenses, incapacitatedSize: size, incapacitated: sp } });
                                  else updateMission(editingMissionId, { expenses: { ...editingMission.expenses, incapacitatedSize: size, incapacitated: sp } });
                                }} />
                              <input type="text" readOnly className="read-only-input" value={editingMission?.expenses?.incapacitated || 0} />
                            </div>
                          </div>

                          <div className="repair-row">
                            <label>Estructura / Críticos (x40)</label>
                            <div className="rearming-input-row">
                              <input type="text" placeholder="Size" className="units-input"
                                value={editingMission?.expenses?.structureSize || ''}
                                disabled={editingMissionId !== 'new'}
                                onChange={e => {
                                  const size = e.target.value.replace(/[^0-9,./+-]/g, '');
                                  const sp = evaluateFormula(size) * 40;
                                  if (editingMissionId === 'new') setNewMission({ ...newMission, expenses: { ...newMission.expenses, structureSize: size, structure: sp } });
                                  else updateMission(editingMissionId, { expenses: { ...editingMission.expenses, structureSize: size, structure: sp } });
                                }} />
                              <input type="text" readOnly className="read-only-input" value={editingMission?.expenses?.structure || 0} />
                            </div>
                          </div>

                          <div className="repair-row">
                            <label>Daño Armadura (x20)</label>
                            <div className="rearming-input-row">
                              <input type="text" placeholder="Size" className="units-input"
                                value={editingMission?.expenses?.armorSize || ''}
                                disabled={editingMissionId !== 'new'}
                                onChange={e => {
                                  const size = e.target.value.replace(/[^0-9,./+-]/g, '');
                                  const sp = evaluateFormula(size) * 20;
                                  if (editingMissionId === 'new') setNewMission({ ...newMission, expenses: { ...newMission.expenses, armorSize: size, armor: sp } });
                                  else updateMission(editingMissionId, { expenses: { ...editingMission.expenses, armorSize: size, armor: sp } });
                                }} />
                              <input type="text" readOnly className="read-only-input" value={editingMission?.expenses?.armor || 0} />
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="calc-subtotal">
                        Total Gastos: {
                          ['recon', 'waypoints', 'rearming', 'injured', 'destroyed', 'incapacitated', 'structure', 'armor']
                            .reduce((sum, key) => sum + evaluateFormula(editingMission?.expenses?.[key]), 0)
                        } SP
                      </div>
                    </div>
                  </div>

                  <div className="calc-summary-row">
                    <div className="checkbox-group">
                      <label>Victoria</label>
                      <input type="checkbox" checked={editingMission?.won || false}
                        disabled={editingMissionId !== 'new'}
                        onChange={e => editingMissionId === 'new' ? setNewMission({ ...newMission, won: e.target.checked }) : updateMission(editingMissionId, { won: e.target.checked })} />
                    </div>
                    <div className={`final-balance-badge ${calculateBalance(editingMission) < 0 ? 'negative' : ''}`}>
                      BALANCE AVENTURA: {calculateBalance(editingMission)} SP
                    </div>
                  </div>

                  {editingMission?.won && (
                    <div className="pilots-rewards-section">
                      <div className="pilots-rewards-header">
                        <h4>PILOTOS</h4>
                        <div className="max-earning-input">
                          <label>Ganancias SP para los pilotos (Máx)</label>
                          <input type="number" value={editingMission?.pilotMaxEarnings ?? 150}
                            disabled={editingMissionId !== 'new'}
                            onChange={e => {
                              const val = e.target.value;
                              editingMissionId === 'new' ? setNewMission({ ...newMission, pilotMaxEarnings: val }) : updateMission(editingMissionId, { pilotMaxEarnings: val });
                            }} />
                        </div>
                      </div>

                      <div className="pilots-distribution-grid">
                        <div className="pilots-col">
                          <h5>Pilotos Heridos / Desasignados</h5>
                          <div className="pilots-assigned-list">
                            {alivePilots.filter(p => editingMission?.pilotAssignments?.[p.id] === 'unassigned').map(p => {
                              const dist = getPilotSPDistribution(editingMission, alivePilots).distribution;
                              return (
                                <div key={p.id} className={`pilot-reward-card unassigned ${editingMissionId !== 'new' ? 'locked' : ''}`} onClick={() => {
                                  if (editingMissionId !== 'new') return;
                                  const newAssigns = { ...(editingMission.pilotAssignments || {}) };
                                  delete newAssigns[p.id]; // delete means assigned (default)
                                  editingMissionId === 'new' ? setNewMission({ ...newMission, pilotAssignments: newAssigns }) : updateMission(editingMissionId, { pilotAssignments: newAssigns });
                                }}>
                                  <span className="p-name">{p.name}</span>
                                  <span className="p-sp">+{dist[p.id] || 0} SP</span>
                                </div>
                              );
                            })}
                            {alivePilots.filter(p => editingMission?.pilotAssignments?.[p.id] === 'unassigned').length === 0 && <p className="empty-mini">Ninguno</p>}
                          </div>
                        </div>

                        <div className="pilots-col">
                          <h5>Pilotos Asignados</h5>
                          <div className="pilots-assigned-list">
                            {alivePilots.filter(p => editingMission?.pilotAssignments?.[p.id] !== 'unassigned').map(p => {
                              const dist = getPilotSPDistribution(editingMission, alivePilots).distribution;
                              const isMVP = editingMission?.mvpPilotId === p.id;
                              return (
                                <div key={p.id} className={`pilot-reward-card assigned ${isMVP ? 'is-mvp' : ''} ${editingMissionId !== 'new' ? 'locked' : ''}`} onClick={() => {
                                  if (editingMissionId !== 'new') return;
                                  const newAssigns = { ...(editingMission.pilotAssignments || {}), [p.id]: 'unassigned' };
                                  editingMissionId === 'new' ? setNewMission({ ...newMission, pilotAssignments: newAssigns }) : updateMission(editingMissionId, { pilotAssignments: newAssigns });
                                }}>
                                  <div className="p-info">
                                    <span className="p-name">{p.name}</span>
                                    <span className="p-sp">+{dist[p.id] || 0} SP</span>
                                  </div>
                                  <button className={`mvp-btn ${isMVP ? 'active' : ''}`}
                                    disabled={editingMissionId !== 'new'}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      const newMVP = isMVP ? null : p.id;
                                      editingMissionId === 'new' ? setNewMission({ ...newMission, mvpPilotId: newMVP }) : updateMission(editingMissionId, { mvpPilotId: newMVP });
                                    }}>
                                    MVP
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>

                      <div className={`warchest-final-balance ${getPilotSPDistribution(editingMission, alivePilots).warchest < 0 ? 'negative' : ''}`}>
                        BALANCE PARA EL WARCHEST: {getPilotSPDistribution(editingMission, alivePilots).warchest} SP
                      </div>
                    </div>
                  )}

                  <textarea
                    placeholder="Detalles de la misión..."
                    className="mission-details-area"
                    value={editingMission?.details || ''}
                    onChange={e => editingMissionId === 'new' ? setNewMission({ ...newMission, details: e.target.value }) : updateMission(editingMissionId, { details: e.target.value })}
                  />
                </div>
              </div>

              <div className="modal-actions">
                {editingMissionId === 'new' ? (
                  <button
                    disabled={!newMission.number || !newMission.name}
                    onClick={() => { addMission(); setEditingMissionId(null); }}
                  >
                    Guardar Misión
                  </button>
                ) : (
                  <>
                    <button onClick={() => setEditingMissionId(null)}>Cerrar</button>
                    <button className="btn-danger" onClick={() => { deleteMission(editingMissionId); setEditingMissionId(null); }}>Eliminar</button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {editingPilotId && (
          <div className="modal-overlay" onClick={() => setEditingPilotId(null)}>
            <div className="modal-content modal-pilot" onClick={e => e.stopPropagation()}>
              <h3>Editar Piloto</h3>
              <div className="form-row">
                <input type="text" placeholder="Nombre" className="flex-1"
                  value={campaignPilots.find(p => p.id == editingPilotId)?.name || ''}
                  onChange={e => updatePilot(editingPilotId, { name: e.target.value })} />
              </div>
              <div className="form-row">
                <div className="pilot-sp-display">
                  SP: <strong>{campaignPilots.find(p => p.id == editingPilotId)?.sp || 0}</strong>
                </div>
                <div className="checkbox-group">
                  <label>Vivo</label>
                  <input type="checkbox"
                    checked={campaignPilots.find(p => p.id == editingPilotId)?.alive ?? true}
                    onChange={e => updatePilot(editingPilotId, { alive: e.target.checked })} />
                </div>
              </div>
              <div className="modal-actions">
                {campaignPilots.find(p => p.id == editingPilotId)?.sp === 150 && (
                  <button className="delete-btn" onClick={() => {
                    if (window.confirm('¿Eliminar piloto? Esto devolverá 150 SP al Warchest.')) {
                      deletePilot(editingPilotId);
                      setEditingPilotId(null);
                    }
                  }}>Eliminar (Recibe 150SP)</button>
                )}
                <button className="close-btn" onClick={() => setEditingPilotId(null)}>Cerrar</button>
              </div>
            </div>
          </div>
        )}
      </>
    );
  };

  return (
    <div className={`app-container phase-${currentPhase}`}>
      <datalist id="mech-suggestions">
        {mechsDB.map((m, i) => (
          <option key={i} value={m.name} />
        ))}
      </datalist>
      <header>
        <div className="header-left">
          <div className="logo" onClick={() => { setCurrentSection('aces-ia'); setCurrentPhase('mantenimiento'); }} style={{ cursor: 'pointer' }}>
            <Cpu size={24} />
            BATTLETECH ACES
          </div>

          <div className="section-nav">
            <button
              className={`section-tab ${currentSection === 'aces-ia' ? 'active' : ''}`}
              onClick={() => setCurrentSection('aces-ia')}
            >
              ACES IA
            </button>
            <button
              className={`section-tab ${currentSection === 'campana' ? 'active' : ''}`}
              onClick={() => setCurrentSection('campana')}
            >
              {isCampaignActive ? `CAMPAÑA: ${campaignCode.toUpperCase()}` : 'CAMPAÑA'}
            </button>
          </div>

          <div className="header-toggles">
            <label className={`header-toggle ${useHexMove ? 'active' : ''}`} title="Mostrar movimiento en hexágonos">
              <input
                type="checkbox"
                checked={useHexMove}
                onChange={(e) => setUseHexMove(e.target.checked)}
              />
              <span className="header-toggle-track">
                <span className="header-toggle-thumb" />
              </span>
              <span className="header-toggle-label">Hex</span>
            </label>

            <label className={`header-toggle ${isAiEnabled ? 'active' : ''}`} title="Mostrar funciones de IA y Comandante">
              <input
                type="checkbox"
                checked={isAiEnabled}
                onChange={(e) => {
                  const next = e.target.checked;
                  setIsAiEnabled(next);
                  if (!next) setCurrentPhase('mantenimiento');
                }}
              />
              <span className="header-toggle-track">
                <span className="header-toggle-thumb" />
              </span>
              <span className="header-toggle-label">IA</span>
            </label>
          </div>

          {currentSection === 'aces-ia' && (
            <div className="phase-controls">
              <button
                className={`phase-btn ${currentPhase === 'mantenimiento' ? 'active' : ''}`}
                onClick={() => setCurrentPhase('mantenimiento')}
              >
                Mantenimiento
              </button>
              {isAiEnabled && (
                <>
                  <button
                    className={`phase-btn ${currentPhase === 'iniciativa' ? 'active' : ''}`}
                    onClick={startIniciativa}
                  >
                    <Zap size={18} /> Iniciativa
                  </button>
                  <button
                    className={`phase-btn ${currentPhase === 'movimiento' ? 'active' : ''}`}
                    onClick={startMovimiento}
                    disabled={mechs.length === 0}
                  >
                    <Play size={18} /> Movimiento
                  </button>
                  <button
                    className={`phase-btn ${currentPhase === 'combate' ? 'active' : ''}`}
                    onClick={startCombate}
                    disabled={mechs.length === 0}
                  >
                    <Sword size={18} /> Combate
                  </button>
                  <button
                    className={`phase-btn ${currentPhase === 'recibir-dano' ? 'active' : ''}`}
                    onClick={() => {
                      cancelEditMechName();
                      setCurrentPhase('recibir-dano');
                    }}
                    disabled={mechs.length === 0}
                  >
                    <ShieldAlert size={18} /> Recibir daño
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        <div className="header-right">
          {currentSection === 'aces-ia' && currentPhase === 'mantenimiento' && (
            <>
              {isAiEnabled && (
                <div className="commander-setup">
                  <User size={18} />
                  <select value={selectedCommander} onChange={(e) => setSelectedCommander(e.target.value)}>
                    <option value="Mechwarrior Clan Jade Falcon">Mechwarrior Clan Jade Falcon</option>
                    <option value="StarCaptain Clan Jade Falcon">StarCaptain Clan Jade Falcon</option>
                  </select>
                  <select value={commanderCard} onChange={(e) => setCommanderCard(e.target.value)}>
                    {["A", "B", "C", "D", "E"].map(letter => (
                      <option key={letter} value={letter}>Carta {letter}</option>
                    ))}
                  </select>
                </div>
              )}

              <form className="add-mech-form" onSubmit={addMech}>
                <div className="input-group">
                  <label>Nombre del Mech</label>
                  <SearchableMechInput
                    placeholder="Buscar mech..."
                    value={newName}
                    onChange={(val) => setNewName(val)}
                    onSelect={(val) => {
                      setNewName(val);
                      const found = mechsDB.find(m => m.name === val);
                      if (found) {
                        setNewOV(found.overheat || '');
                        handleMoveChange(found.move || '');
                        setNewDmg(found.damage || { S: '0', M: '0', L: '0' });
                        setNewArmor(found.armor ?? '');
                        setNewStructure(found.structure ?? '');
                        setNewSize(found.size ?? '');
                        setNewAbilities(found.abilities || '');
                        setNewType(resolveMechTypeFromDB(found));
                      }
                    }}
                  />
                </div>

                <div className="input-group">
                  <label>Tipo</label>
                  <select value={newType} onChange={(e) => setNewType(e.target.value)}>
                    {MECH_TYPES.map(type => (
                      <option key={type} value={type}>{type}</option>
                    ))}
                  </select>
                </div>

                <div className="input-group">
                  <label>OV</label>
                  <input
                    type="number"
                    placeholder="OV"
                    min="0"
                    max="4"
                    value={newOV}
                    onChange={(e) => setNewOV(e.target.value)}
                    style={{ width: '60px' }}
                    title="Overheating (OV) 0-4"
                    autoComplete="off"
                  />
                </div>

                <div className="input-group">
                  <label>Move</label>
                  <input
                    type="text"
                    placeholder="Move"
                    value={newMove}
                    onChange={(e) => handleMoveChange(e.target.value)}
                    style={{ width: '60px' }}
                    title="Movimiento"
                    autoComplete="off"
                  />
                </div>

                <div className="input-group">
                  <label>TMM</label>
                  <input
                    type="text"
                    placeholder="TMM"
                    value={newTMM}
                    onChange={(e) => setNewTMM(e.target.value)}
                    style={{ width: '60px' }}
                    title="TMM"
                    autoComplete="off"
                  />
                </div>

                <div className="input-group-row">
                  <div className="input-group">
                    <label style={{ textAlign: 'center' }}>S</label>
                    <input type="text" value={newDmg.S} onChange={(e) => setNewDmg({ ...newDmg, S: e.target.value })} style={{ width: '45px', textAlign: 'center' }} title="Damage Corto" autoComplete="off" />
                  </div>
                  <div className="input-group">
                    <label style={{ textAlign: 'center' }}>M</label>
                    <input type="text" value={newDmg.M} onChange={(e) => setNewDmg({ ...newDmg, M: e.target.value })} style={{ width: '45px', textAlign: 'center' }} title="Damage Medio" autoComplete="off" />
                  </div>
                  <div className="input-group">
                    <label style={{ textAlign: 'center' }}>L</label>
                    <input type="text" value={newDmg.L} onChange={(e) => setNewDmg({ ...newDmg, L: e.target.value })} style={{ width: '45px', textAlign: 'center' }} title="Damage Largo" autoComplete="off" />
                  </div>
                </div>

                <div className="input-group-row">
                  <div className="input-group">
                    <label style={{ textAlign: 'center' }}>A</label>
                    <input type="number" placeholder="A" min="0" value={newArmor} onChange={(e) => setNewArmor(e.target.value)} style={{ width: '50px', textAlign: 'center' }} title="Armadura máxima (A)" autoComplete="off" />
                  </div>
                  <div className="input-group">
                    <label style={{ textAlign: 'center' }}>S</label>
                    <input type="number" placeholder="S" min="0" value={newStructure} onChange={(e) => setNewStructure(e.target.value)} style={{ width: '50px', textAlign: 'center' }} title="Estructura máxima (S)" autoComplete="off" />
                  </div>
                  <div className="input-group">
                    <label style={{ textAlign: 'center' }}>SZ</label>
                    <input type="number" placeholder="SZ" min="0" value={newSize} onChange={(e) => setNewSize(e.target.value)} style={{ width: '50px', textAlign: 'center' }} title="Tamaño (SZ)" autoComplete="off" />
                  </div>
                </div>

                <button type="submit">
                  <Plus size={18} />
                  Añadir
                </button>
                <button type="button" className="add-from-btn" onClick={openImportModal} title="Añadir mechs desde una campaña">
                  <Download size={18} />
                  Añadir desde
                </button>
                {mechs.length > 0 && (
                  <button type="button" className="delete-all-btn" onClick={removeAllMechs} title="Eliminar todos los mechs">
                    <Trash2 size={18} />
                    Eliminar todos
                  </button>
                )}
              </form>
            </>)}
        </div>
      </header>

      <main className={currentSection === 'campana' ? 'campana-main' : ((!isAiEnabled || currentPhase === 'recibir-dano') ? 'no-commander-main' : '')}>
        {currentSection === 'aces-ia' ? (
          <>
            {(currentPhase === 'mantenimiento' || currentPhase === 'recibir-dano') && visibleMechs.length === 0 ? (
              <div className="empty-state">
                <p>No hay mechs añadidos. ¡Crea uno para empezar!</p>
              </div>
            ) : (
              <div className="content-area">
                {currentPhase === 'movimiento' || currentPhase === 'combate' ? (
                  <div className="movement-phase">
                    <div className="movement-sidebar">
                      {visibleMechs.map((m, i) => (
                        <div
                          key={m.id}
                          className={`sidebar-item ${i === activeMechIndex ? 'active' : ''} ${i < activeMechIndex ? 'completed' : ''}`}
                        >
                          <div className="sidebar-info">
                            <span className="sidebar-name"><MechDisplayName mech={m} /></span>
                          </div>
                          <div className={`card-display-sidebar ${currentPhase}`}>
                            {m.currentCard && <img src={m.currentCard} alt="Mech Header" />}
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="movement-main">
                      <div className="active-mech-display">
                        {activeMech ? (
                          <>
                            <div className="mech-header">
                              <h2><MechDisplayName mech={activeMech} /></h2>
                              {renderTypeAndSkillRow(activeMech)}
                              <div className="principal-stats">
                                <div className="stats-controls-row">
                                  {renderHeatBadge(activeMech, currentPhase === 'combate')}
                                  {renderVitalBadge(activeMech, 'armor', 'A', 'Armadura (Actual / Máxima)', currentPhase === 'combate')}
                                  {renderVitalBadge(activeMech, 'structure', 'S', 'Estructura (Actual / Máxima)', currentPhase === 'combate')}
                                </div>
                                <div className="stats-core-row">
                                  {renderCoreStats(activeMech)}
                                </div>
                              </div>
                              {renderCriticalMessages(activeMech)}
                              {renderAbilities(activeMech)}
                            </div>
                            <div className={`card-display-principal ${currentPhase} ${activeMech.type === 'None' ? 'role-none' : ''}`}>
                              {activeMech.type === 'None' && currentPhase === 'combate' ? (
                                <img
                                  src={`${import.meta.env.BASE_URL.replace(/\/$/, "")}/assets/Commander/${selectedCommander}/${selectedCommander} ${commanderCard}.png`}
                                  alt="Commander Card"
                                  className="none-role-combat-card"
                                />
                              ) : activeMech.currentCard && (
                                <img src={activeMech.currentCard} alt="Mech Card" />
                              )}
                            </div>
                            <div className="movement-nav">
                              <button className="secondary-btn" onClick={prevMech} disabled={activeMechIndex === 0}>
                                Anterior
                              </button>
                              <div className="mech-counter">
                                {activeMechIndex + 1} / {visibleMechs.length}
                              </div>
                              {activeMechIndex === visibleMechs.length - 1 ? (
                                <button
                                  className="primary-btn phase-transition"
                                  onClick={() => {
                                    if (currentPhase === 'movimiento') startCombate();
                                    else setCurrentPhase('mantenimiento');
                                  }}
                                >
                                  {currentPhase === 'movimiento' ? (
                                    <><Sword size={18} /> Combate</>
                                  ) : (
                                    <><RefreshCw size={18} /> Finalizar Turno</>
                                  )}
                                </button>
                              ) : (
                                <button className="primary-btn" onClick={nextMech}>
                                  Siguiente mech
                                </button>
                              )}
                            </div>
                          </>
                        ) : (
                          <div className="no-mech-selected">No hay mechs para esta fase</div>
                        )}
                      </div>
                    </div>
                  </div>
                ) : (
                  <>
                    {currentPhase === 'iniciativa' && (
                      <div className="initiative-toolbar">
                        <button
                          type="button"
                          className="primary-btn draw-cards-btn"
                          onClick={drawAiCards}
                          disabled={mechs.length === 0}
                          title="Robar nuevas cartas de IA para todos los mechs"
                        >
                          <Shuffle size={18} />
                          Robar cartas de IA
                        </button>
                      </div>
                    )}
                    {currentPhase === 'recibir-dano' && (
                      <div className="damage-toolbar">
                        <div className="damage-toolbar-info">
                          <ShieldAlert size={20} />
                          <div>
                            <strong>Recibir daño</strong>
                            <span>Los cambios no se aplicarán hasta pulsar &quot;Aplicar daños&quot;.</span>
                          </div>
                        </div>
                        <div className="damage-toolbar-actions">
                          <button
                            type="button"
                            className="secondary-btn damage-changes-btn"
                            onClick={() => setIsDamageChangesModalOpen(true)}
                          >
                            <ListChecks size={18} />
                            Cambios ({pendingDamageChanges.length})
                          </button>
                          <button
                            type="button"
                            className="secondary-btn damage-undo-btn"
                            onClick={discardDamageDrafts}
                            disabled={pendingDamageChanges.length === 0}
                          >
                            <RotateCcw size={18} />
                            Deshacer
                          </button>
                          <button
                            type="button"
                            className="primary-btn damage-apply-btn"
                            onClick={() => setIsApplyDamageConfirmOpen(true)}
                            disabled={pendingDamageChanges.length === 0}
                          >
                            <Check size={18} />
                            Aplicar daños
                          </button>
                        </div>
                      </div>
                    )}
                  <div className={`mechs-grid ${currentPhase === 'recibir-dano' ? 'mantenimiento' : currentPhase}`}>
                    {visibleMechs.map((mech, index) => {
                      const isMaintenanceLike = currentPhase === 'mantenimiento' || currentPhase === 'recibir-dano';
                      const viewMech = currentPhase === 'recibir-dano' ? getDamageViewMech(mech) : mech;
                      const hasPendingDamage = currentPhase === 'recibir-dano' && pendingDamageChanges.some(c => c.id === mech.id);
                      const mechImg = isMaintenanceLike
                        ? mechsDB.find(m => m.name === (viewMech.baseName || viewMech.name))?.imagelink
                        : null;
                      return (
                      <div
                        key={mech.id}
                        className={`mech-card-view ${isMaintenanceLike ? 'mantenimiento' : currentPhase} ${hasPendingDamage ? 'has-pending-damage' : ''}`}
                        draggable={currentPhase === 'iniciativa'}
                        onDragStart={(e) => onDragStart(e, index)}
                        onDragOver={(e) => onDragOver(e, index)}
                        onDrop={(e) => onDrop(e, index)}
                      >
                        {isMaintenanceLike && mechImg && (
                          <img
                            src={mechImg}
                            alt=""
                            aria-hidden="true"
                            className="mech-bg-image"
                          />
                        )}
                        <div className="mech-header">
                          {currentPhase === 'iniciativa' && (
                            <div className="reorder-btns">
                              <button onClick={() => moveMech(index, -1)} disabled={index === 0}>
                                <ChevronUp size={16} />
                              </button>
                              <button onClick={() => moveMech(index, 1)} disabled={index === mechs.length - 1}>
                                <ChevronDown size={16} />
                              </button>
                            </div>
                          )}
                          {!isMaintenanceLike && (
                            <div className={`card-display-${currentPhase}`}>
                              {mech.currentCard ? (
                                <img
                                  src={mech.currentCard}
                                  alt="Mech Card"
                                  className="card-image"
                                />
                              ) : (
                                <div className="no-card">Sin carta</div>
                              )}
                            </div>
                          )}

                          <div className="mech-info">
                            <div className="mech-title-row">
                              {isMaintenanceLike && editingMechId === viewMech.id ? (
                                <form
                                  className="mech-name-edit-form"
                                  onSubmit={(e) => {
                                    e.preventDefault();
                                    saveMechName(viewMech.id);
                                  }}
                                >
                                  <input
                                    type="text"
                                    value={editingMechName}
                                    onChange={(e) => setEditingMechName(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Escape') cancelEditMechName();
                                    }}
                                    className="mech-name-edit-input"
                                    autoFocus
                                    autoComplete="off"
                                  />
                                  <button type="submit" className="save-name-btn" title="Guardar nombre">
                                    <Check size={16} />
                                  </button>
                                  <button type="button" className="cancel-name-btn" onClick={cancelEditMechName} title="Cancelar">
                                    <X size={16} />
                                  </button>
                                </form>
                              ) : (
                                <h2><MechDisplayName mech={viewMech} /></h2>
                              )}
                              {isMaintenanceLike && (
                                <div className="mech-actions">
                                  <button
                                    type="button"
                                    className="edit-btn"
                                    onClick={() => startEditMechName(viewMech)}
                                    title="Editar nombre"
                                  >
                                    <Pencil size={18} />
                                  </button>
                                  {currentPhase === 'mantenimiento' && (
                                    <>
                                      <button
                                        type="button"
                                        className="copy-btn"
                                        onClick={() => copyMech(mech)}
                                        title="Copiar Mech"
                                      >
                                        <Copy size={18} />
                                      </button>
                                      <button
                                        type="button"
                                        className="remove-btn"
                                        onClick={() => removeMech(mech.id, getMechRawDisplayName(mech))}
                                        title="Eliminar Mech"
                                      >
                                        <Trash2 size={18} />
                                      </button>
                                    </>
                                  )}
                                </div>
                              )}
                            </div>
                            {isMaintenanceLike && (
                              <>
                                {renderTypeAndSkillRow(viewMech)}
                                <div className="grid-stats">
                                  <div className="stats-controls-row">
                                    {renderHeatBadge(viewMech, true)}
                                    {renderVitalBadge(viewMech, 'armor', 'A', 'Armadura (Actual / Máxima)', true)}
                                    {renderVitalBadge(viewMech, 'structure', 'S', 'Estructura (Actual / Máxima)', true)}
                                  </div>
                                  <div className="stats-core-row">
                                    {renderCoreStats(viewMech)}
                                  </div>
                                </div>
                                {renderCriticalMessages(viewMech)}
                                {renderAbilities(viewMech)}
                                {renderCriticalHits(viewMech)}
                              </>
                            )}
                          </div>

                          {currentPhase === 'iniciativa' && (
                            <div className="mech-actions">
                              <div className="edge-btns-right">
                                <button onClick={() => moveToFirst(index)} disabled={index === 0} title="MOVE FIRST" className="move-edge-btn">
                                  FIRST
                                </button>
                                <button onClick={() => moveToLast(index)} disabled={index === mechs.length - 1} title="MOVE LAST" className="move-edge-btn">
                                  LAST
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                      );
                    })}
                  </div>
                  </>
                )}
              </div>
            )}

            {isAiEnabled && currentPhase !== 'recibir-dano' && (
              <div className="commander-sidebar">
                <div className="commander-persistent-card">
                  <h3>COMANDANTE</h3>
                  <div className="full-card">
                    <img
                      src={`${import.meta.env.BASE_URL.replace(/\/$/, "")}/assets/Commander/${selectedCommander}/${selectedCommander} ${commanderCard}.png`}
                      alt="Commander Card"
                    />
                  </div>
                  <div className="commander-name">{selectedCommander}</div>
                </div>
              </div>
            )}
          </>
        ) : (
          isCampaignActive ? (
            renderCampaignDetail()
          ) : (
            <div className="campaign-container">
              <div className="campaign-card">
                <h2>Campaña</h2>
                <p>Introduce el código de tu campaña para continuar.</p>
                <form className="campaign-input-group" onSubmit={handleEnterCampaign}>
                  <input
                    type="text"
                    placeholder="Código de campaña..."
                    value={campaignCode}
                    onChange={(e) => setCampaignCode(e.target.value)}
                    autoComplete="off"
                  />
                  <button className="primary-btn" type="submit">
                    Entrar
                  </button>
                </form>
              </div>
            </div>
          )
        )}
      </main>

      {isApplyDamageConfirmOpen && (
        <div className="modal-overlay" onClick={() => setIsApplyDamageConfirmOpen(false)}>
          <div className="modal-content modal-confirm" onClick={e => e.stopPropagation()} style={{ maxWidth: '430px', textAlign: 'center' }}>
            <div className="confirm-icon" style={{ color: 'var(--primary)', marginBottom: '1rem' }}>
              <ShieldAlert size={48} />
            </div>
            <h3>Confirmar aplicación de daños</h3>
            <p style={{ marginBottom: '1.5rem', lineHeight: '1.5' }}>
              ¿Estás seguro de que quieres aplicar los cambios pendientes en <strong>{pendingDamageChanges.length}</strong> {pendingDamageChanges.length === 1 ? 'mech' : 'mechs'}?
              <br /><br />
              <span style={{ fontSize: '0.8rem', opacity: 0.8 }}>
                Una vez aplicados, los cambios serán definitivos y solo podrán modificarse manualmente en Mantenimiento.
              </span>
            </p>
            <div className="modal-actions" style={{ justifyContent: 'center', gap: '1rem' }}>
              <button type="button" className="secondary-btn" onClick={() => setIsApplyDamageConfirmOpen(false)}>
                Cancelar
              </button>
              <button type="button" className="primary-btn" onClick={confirmApplyDamage}>
                Aplicar daños
              </button>
            </div>
          </div>
        </div>
      )}

      {isDamageChangesModalOpen && (
        <div className="modal-overlay" onClick={() => setIsDamageChangesModalOpen(false)}>
          <div className="modal-content damage-changes-modal" onClick={e => e.stopPropagation()}>
            <h3>Cambios pendientes ({pendingDamageChanges.length})</h3>
            {pendingDamageChanges.length === 0 ? (
              <p className="empty-text">No hay cambios pendientes por aplicar.</p>
            ) : (
              <div className="damage-changes-list">
                {pendingDamageChanges.map(item => (
                  <div key={item.id} className="damage-change-card">
                    <div className="damage-change-mech-name">
                      <MechDisplayName mech={item.mech} />
                    </div>
                    <ul className="damage-change-items">
                      {item.diffs.map((diff, i) => (
                        <li key={i}>{diff}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
            <div className="modal-actions">
              <button type="button" className="primary-btn" onClick={() => setIsDamageChangesModalOpen(false)}>
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {isImportModalOpen && (() => {
        const importEntries = importCampaignMechs
          .map((cm, idx) => ({
            cm,
            itemKey: cm.id ?? `idx-${idx}`,
            ...buildCampaignMechData(cm)
          }))
          .sort((a, b) => {
            const pvA = parseInt(a.cm.pv, 10) || 0;
            const pvB = parseInt(b.cm.pv, 10) || 0;
            const nameCmp = (a.cm.name || '').localeCompare(b.cm.name || '', 'es', { sensitivity: 'base' });
            if (importSortMode === 'name') {
              return nameCmp !== 0 ? nameCmp : pvA - pvB;
            }
            return pvA !== pvB ? pvA - pvB : nameCmp;
          });
        const selectedImportMechs = selectedImportIds
          .map(key => importEntries.find(e => e.itemKey === key))
          .filter(Boolean);
        const selectedPVTotal = selectedImportMechs.reduce((sum, e) => sum + (parseInt(e.cm.pv, 10) || 0), 0);
        const parsedBudget = parseInt(importBudget, 10);
        const budgetValue = Number.isNaN(parsedBudget) ? 0 : parsedBudget;
        const availablePVs = budgetValue - selectedPVTotal;

        return (
        <div className="modal-overlay" onClick={() => setIsImportModalOpen(false)}>
          <div className="modal-content import-modal-content" onClick={e => e.stopPropagation()}>
            <h3>Añadir desde Campaña</h3>

            <div className="import-modal-top">
              <div className="import-top-row">
                <div className="input-group" style={{ flex: 1 }}>
                  <label htmlFor="import-campaign-code">Campaña</label>
                  <input
                    id="import-campaign-code"
                    type="text"
                    placeholder="Código de campaña..."
                    value={importCampaignCode}
                    onChange={(e) => setImportCampaignCode(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        loadCampaignMechsForImport();
                      }
                    }}
                    autoComplete="off"
                  />
                </div>
                <button
                  type="button"
                  className="primary-btn import-load-btn"
                  onClick={loadCampaignMechsForImport}
                  disabled={!importCampaignCode.trim() || isLoadingImportCampaign}
                >
                  {isLoadingImportCampaign ? 'Cargando...' : 'Cargar'}
                </button>
              </div>

              <div className="import-budget-row">
                <div className="input-group import-budget-group">
                  <label htmlFor="import-budget">Budget</label>
                  <input
                    id="import-budget"
                    type="text"
                    inputMode="numeric"
                    placeholder="0"
                    value={importBudget}
                    onChange={(e) => setImportBudget(e.target.value)}
                    autoComplete="off"
                  />
                </div>
                <div className={`import-available-pvs ${availablePVs < 0 ? 'negative' : ''}`}>
                  PVs disponibles: <strong>{availablePVs}</strong>
                </div>
              </div>
            </div>

            {importCampaignError && (
              <p className="import-error-text">{importCampaignError}</p>
            )}

            <div className="import-modal-bottom">
              {!importHasLoaded ? (
                <p className="empty-text">Introduce el código de una campaña y pulsa Cargar.</p>
              ) : importCampaignMechs.length === 0 ? (
                <p className="empty-text">Esta campaña no tiene mechs registrados.</p>
              ) : (
                <>
                  <div className="import-list-header">
                    <span>
                      Mechs de la campaña ({selectedImportIds.length}/{importEntries.length} seleccionados)
                    </span>
                    <div className="import-header-actions">
                      <button
                        type="button"
                        className="import-sort-toggle"
                        onClick={() => setImportSortMode(prev => (prev === 'pv' ? 'name' : 'pv'))}
                        title={
                          importSortMode === 'pv'
                            ? 'Ordenado por PV (pulsar para ordenar alfabéticamente)'
                            : 'Ordenado alfabéticamente (pulsar para ordenar por PV)'
                        }
                        aria-label="Cambiar orden entre PV y alfabético"
                        aria-pressed={importSortMode === 'name'}
                      >
                        <span className="import-sort-label">Orden:</span>
                        <span className={`import-sort-option ${importSortMode === 'pv' ? 'active' : ''}`}>PV</span>
                        <span className={`import-sort-option ${importSortMode === 'name' ? 'active' : ''}`}>A-Z</span>
                      </button>
                      {selectedImportIds.length < importEntries.length && (
                        <button
                          type="button"
                          className="import-select-all-btn"
                          onClick={() => setSelectedImportIds(importEntries.map(e => e.itemKey))}
                        >
                          Añadir todos
                        </button>
                      )}
                      {selectedImportIds.length > 0 && (
                        <button
                          type="button"
                          className="import-select-all-btn"
                          onClick={() => setSelectedImportIds([])}
                        >
                          Quitar todos
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="import-cards-grid">
                    {importEntries.map(({ cm, itemKey, mechImg, previewMech }) => {
                      const isSelected = selectedImportIds.includes(itemKey);
                      return (
                        <div
                          key={itemKey}
                          role="button"
                          tabIndex={0}
                          aria-pressed={isSelected}
                          className={`mech-card-view mantenimiento import-mech-card ${isSelected ? 'selected' : ''}`}
                          onClick={() => toggleImportSelection(itemKey)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              toggleImportSelection(itemKey);
                            }
                          }}
                          title={isSelected ? 'Pulsar para quitar' : 'Pulsar para añadir'}
                        >
                          {mechImg && (
                            <img
                              src={mechImg}
                              alt=""
                              aria-hidden="true"
                              className="mech-bg-image"
                            />
                          )}
                          <div className="mech-header">
                            <div className="mech-info">
                              <div className="mech-title-row">
                                <h2>{cm.name}</h2>
                                <div className="import-card-badges">
                                  <span className="import-mech-pv">{cm.pv} PV</span>
                                  <span
                                    className={`import-select-badge ${isSelected ? 'selected' : ''}`}
                                    aria-hidden="true"
                                  >
                                    {isSelected ? <Check size={14} /> : <Plus size={14} />}
                                  </span>
                                </div>
                              </div>
                              <div className="mech-meta-row">
                                <span className="mech-type">{previewMech.type}</span>
                              </div>
                              <div className="grid-stats">
                                <div className="import-stats-row">
                                  {renderVitalBadge(previewMech, 'armor', 'A', 'Armadura (Actual / Máxima)', false)}
                                  {renderVitalBadge(previewMech, 'structure', 'S', 'Estructura (Actual / Máxima)', false)}
                                  {renderCoreStats(previewMech)}
                                </div>
                              </div>
                              {renderAbilities(previewMech)}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>

            <div className="modal-actions">
              <button type="button" className="secondary-btn" onClick={() => setIsImportModalOpen(false)}>
                Cancelar
              </button>
              <button
                type="button"
                className="primary-btn"
                onClick={confirmImportMechs}
                disabled={selectedImportIds.length === 0}
              >
                Aceptar ({selectedImportIds.length})
              </button>
            </div>
          </div>
        </div>
        );
      })()}

      {selectedAbility && (
        <div className="ability-modal-overlay" onClick={() => setSelectedAbility(null)}>
          <div className="ability-modal-content" onClick={e => e.stopPropagation()}>
            <button className="close-modal" onClick={() => setSelectedAbility(null)}>✕</button>
            <h3>{selectedAbility.original}</h3>
            <h4>{selectedAbility.ability}</h4>
            {selectedAbility.summary && <p className="ability-summary"><strong>Resumen:</strong> {selectedAbility.summary}</p>}
            {selectedAbility.rules && <p className="ability-rules"><strong>Reglas:</strong> {selectedAbility.rules}</p>}
          </div>
        </div>
      )}
      {deletionPrompt && (
        <div className="modal-overlay" onClick={() => setDeletionPrompt(null)}>
          <div className="modal-content modal-confirm" onClick={e => e.stopPropagation()} style={{ maxWidth: '400px', textAlign: 'center' }}>
            <div className="confirm-icon" style={{ color: '#ef4444', marginBottom: '1rem' }}>
              <Trash2 size={48} />
            </div>
            <h3>Confirmar eliminación</h3>
            <p style={{ marginBottom: '2rem', lineHeight: '1.5' }}>
              ¿Estás seguro de que quieres eliminar <strong>{deletionPrompt.name}</strong>?
              {deletionPrompt.type === 'mech-campaign' && <><br /><br /><span style={{ fontSize: '0.8rem', opacity: 0.8 }}>Esta acción no reembolsará el SP gastado.</span></>}
            </p>
            <div className="modal-actions" style={{ justifyContent: 'center', gap: '1rem' }}>
              <button className="secondary-btn" onClick={() => setDeletionPrompt(null)}>
                Cancelar
              </button>
              <button
                className="primary-btn"
                style={{ background: '#ef4444', borderColor: '#ef4444' }}
                onClick={() => {
                  if (deletionPrompt.type === 'mech-ia') executeRemoveMech(deletionPrompt.id);
                  else if (deletionPrompt.type === 'all-mechs-ia') executeRemoveAllMechs();
                  else if (deletionPrompt.type === 'mech-campaign') executeRemoveCampaignMech(deletionPrompt.id);
                  else if (deletionPrompt.type === 'keyword') executeRemoveKeyword(deletionPrompt.id);
                }}
              >
                Eliminar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
