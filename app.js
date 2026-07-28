// ═══════════════════════════════════════════════
//  IronForge Components — Chatbot Brain
//  Task 1: Real LLM + Task 2: Live Sheet + Task 4: Carbon API
// ═══════════════════════════════════════════════

const CONFIG = {
    // Google Sheet CSV export URL (live, never cached)
    SHEET_CSV_URL: 'https://docs.google.com/spreadsheets/d/1q24pjpbT-C6EhVXO2U-Ugjf9rEYyBtIaLXLNMeNYYM4/export?format=csv',
    // Carbon Intensity API
    CARBON_API_URL: 'https://api.carbonintensity.org.uk/intensity',
    // Cloudflare Worker proxy for OpenAI (set after deploying worker)
    LLM_PROXY_URL: '',  // Set this to your worker URL
    // For local testing only — never deploy with this in client code
    OPENAI_KEY_DIRECT: '',
};

// ── DOM refs ──
const chatMain     = document.getElementById('chatMain');
const messagesEl   = document.getElementById('messages');
const welcomeEl    = document.getElementById('welcomeScreen');
const typingEl     = document.getElementById('typingIndicator');
const userInput    = document.getElementById('userInput');
const sendBtn      = document.getElementById('sendBtn');

let conversationHistory = [];
let isLoading = false;

// ═══════════════════════════════════════════════
//  Google Sheets — Live Data Fetch
// ═══════════════════════════════════════════════

async function fetchPartsCatalogue() {
    try {
        const res = await fetch(CONFIG.SHEET_CSV_URL + '&_=' + Date.now());
        const text = await res.text();
        return parseCSV(text);
    } catch (err) {
        console.error('[Sheet] Fetch failed:', err);
        return null;
    }
}

function parseCSV(csv) {
    const lines = csv.trim().split('\n');
    if (lines.length < 2) return [];
    const headers = lines[0].split(',').map(h => h.trim());
    const rows = [];
    for (let i = 1; i < lines.length; i++) {
        const vals = parseCSVLine(lines[i]);
        if (vals.length === headers.length) {
            const obj = {};
            headers.forEach((h, idx) => obj[h] = vals[idx]);
            rows.push(obj);
        }
    }
    return rows;
}

function parseCSVLine(line) {
    const result = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
            if (inQuotes && line[i + 1] === '"') {
                current += '"';
                i++;
            } else {
                inQuotes = !inQuotes;
            }
        } else if (ch === ',' && !inQuotes) {
            result.push(current.trim());
            current = '';
        } else {
            current += ch;
        }
    }
    result.push(current.trim());
    return result;
}

function formatCatalogueForLLM(parts) {
    if (!parts || parts.length === 0) return 'Parts catalogue unavailable.';
    let text = 'LIVE PARTS CATALOGUE (fetched from Google Sheets at query time):\n\n';
    text += 'Part No | Item Name | Category | Material | Price (EUR) | Unit | MOQ | Lead Time (days) | In Stock | Slots This Week | Special Offer | Description\n';
    text += '--- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | ---\n';
    for (const p of parts) {
        text += `${p.part_no}|${p.item_name}|${p.category}|${p.material}|${p.price_eur}|${p.unit}|${p.moq}|${p.lead_time_days}|${p.in_stock}|${p.slots_this_week}|${p.special_offer || 'None'}|${p.description}\n`;
    }
    return text;
}

// ═══════════════════════════════════════════════
//  Carbon Intensity — Live API Fetch
// ═══════════════════════════════════════════════

async function fetchCarbonIntensity() {
    try {
        const res = await fetch(CONFIG.CARBON_API_URL);
        const data = await res.json();
        if (data.data && data.data[0]) {
            const d = data.data[0];
            return {
                from: d.from,
                to: d.to,
                intensity: d.intensity.actual || d.intensity.forecast,
                index: d.intensity.index,
                forecast: d.intensity.forecast
            };
        }
        return null;
    } catch (err) {
        console.error('[Carbon] Fetch failed:', err);
        return null;
    }
}

function formatCarbonForLLM(carbon) {
    if (!carbon) return 'Carbon intensity data unavailable.';
    return `LIVE UK CARBON INTENSITY (fetched at query time):\n- Current: ${carbon.intensity} gCO2/kWh\n- Index: ${carbon.index}\n- Forecast: ${carbon.forecast} gCO2/kWh\n- Period: ${carbon.from} to ${carbon.to}`;
}

// ═══════════════════════════════════════════════
//  LLM Brain — OpenAI via Cloudflare Worker Proxy
// ═══════════════════════════════════════════════

async function callLLM(userMessage, partsData, carbonData) {
    const catalogueText = formatCatalogueForLLM(partsData);
    const carbonText = formatCarbonForLLM(carbonData);

    const systemPrompt = `You are a helpful customer service assistant for IronForge Components, an industrial manufacturing parts supplier based in the UK. You have access to a LIVE parts catalogue and LIVE UK carbon intensity data.

RULES:
1. You MUST answer based on the live data provided below. Never fabricate prices, stock levels, or product details.
2. When quoting prices or stock, always note that this data is live from our systems.
3. If you encounter a value that seems implausible (e.g. an extremely high price, a negative lead time), flag it to the user honestly. Do not silently correct or ignore unusual data — report it faithfully and add a note that it may need verification.
4. For off-topic questions (not related to IronForge Components, parts, manufacturing, or our services), answer politely that you are a parts assistant and can only help with IronForge-related queries. Be helpful and suggest what you CAN help with.
5. If asked about carbon intensity or environmental impact of manufacturing, use the live carbon data provided.
6. Be professional, concise, and helpful. Use bullet points or tables when listing multiple parts.
7. Always be honest about what the data says — if a part is out of stock, say so clearly.

${catalogueText}

${carbonText}`;

    // Build messages array
    const messages = [
        { role: 'system', content: systemPrompt },
        ...conversationHistory,
        { role: 'user', content: userMessage }
    ];

    // Call via Cloudflare Worker proxy
    if (CONFIG.LLM_PROXY_URL) {
        const res = await fetch(CONFIG.LLM_PROXY_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ messages })
        });
        const data = await res.json();
        return data.choices?.[0]?.message?.content || 'Sorry, I could not process that request.';
    }

    // Fallback: direct call (for local testing only — DO NOT deploy with this)
    if (CONFIG.OPENAI_KEY_DIRECT) {
        const res = await fetch('https://api.openai.com/v1/chat/completions', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': 'Bearer ' + CONFIG.OPENAI_KEY_DIRECT
            },
            body: JSON.stringify({
                model: 'gpt-4o-mini',
                messages,
                temperature: 0.3,
                max_tokens: 1024
            })
        });
        const data = await res.json();
        return data.choices?.[0]?.message?.content || 'Sorry, I could not process that request.';
    }

    return 'LLM proxy not configured. Please set CONFIG.LLM_PROXY_URL.';
}

// ═══════════════════════════════════════════════
//  Chat UI
// ═══════════════════════════════════════════════

function addMessage(text, sender) {
    welcomeEl.style.display = 'none';
    const msg = document.createElement('div');
    msg.className = `msg ${sender}`;

    const avatar = document.createElement('div');
    avatar.className = 'msg-avatar';
    avatar.textContent = sender === 'bot' ? 'IF' : 'You';

    const bubble = document.createElement('div');
    bubble.className = 'msg-bubble';
    bubble.innerHTML = text;

    msg.appendChild(avatar);
    msg.appendChild(bubble);
    messagesEl.appendChild(msg);
    chatMain.scrollTop = chatMain.scrollHeight;
    return bubble;
}

function showTyping() { typingEl.style.display = 'flex'; chatMain.scrollTop = chatMain.scrollHeight; }
function hideTyping() { typingEl.style.display = 'none'; }

async function handleSend() {
    const text = userInput.value.trim();
    if (!text || isLoading) return;
    isLoading = true;
    userInput.value = '';
    userInput.style.height = 'auto';

    addMessage(text, 'user');
    conversationHistory.push({ role: 'user', content: text });

    showTyping();

    try {
        // Fetch live data in parallel
        const [partsData, carbonData] = await Promise.all([
            fetchPartsCatalogue(),
            fetchCarbonIntensity()
        ]);

        // Log data fetch for evidence
        console.log('[Live Data] Parts fetched:', partsData?.length, 'items');
        console.log('[Live Data] Carbon:', carbonData);

        const reply = await callLLM(text, partsData, carbonData);
        hideTyping();
        addMessage(reply, 'bot');
        conversationHistory.push({ role: 'assistant', content: reply });

        // Keep conversation history manageable
        if (conversationHistory.length > 20) {
            conversationHistory = conversationHistory.slice(-20);
        }
    } catch (err) {
        hideTyping();
        addMessage('Sorry, something went wrong. Please try again.', 'bot');
        console.error('[Chat] Error:', err);
    }

    isLoading = false;
}

// ── Event Listeners ──
sendBtn.addEventListener('click', handleSend);

userInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        handleSend();
    }
});

// Auto-resize textarea
userInput.addEventListener('input', () => {
    userInput.style.height = 'auto';
    userInput.style.height = Math.min(userInput.scrollHeight, 120) + 'px';
});

// Quick prompts
document.querySelectorAll('.prompt-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        userInput.value = btn.dataset.msg;
        handleSend();
    });
});

// ── Initial log ──
console.log('[IronForge Chatbot] Loaded. Data sources: Google Sheets CSV + Carbon Intensity API');
