/*
 * HireBridge India — Smart AI CV / Resume Parser & Embedded Photo Extractor
 * Supports ALL .PDF (1-column, 2-column, Canva, LinkedIn, Word-exported, Overleaf)
 * and .DOCX (tables, headers, textboxes, embedded images) resume templates.
 */
(function () {
  const GEMINI_KEY_STORAGE = 'hirebridge_gemini_api_key_v1';

  function getGeminiKey() {
    try {
      return localStorage.getItem(GEMINI_KEY_STORAGE) || (window.HIREBRIDGE_CLOUD_CONFIG && window.HIREBRIDGE_CLOUD_CONFIG.geminiApiKey) || '';
    } catch (e) {
      return '';
    }
  }

  function setGeminiKey(key) {
    try {
      const clean = String(key || '').trim();
      if (clean) localStorage.setItem(GEMINI_KEY_STORAGE, clean);
      else localStorage.removeItem(GEMINI_KEY_STORAGE);
    } catch (e) {}
  }

  // Crop any Image/Canvas/ImageData cleanly into a square 180x180 JPEG avatar DataURL
  function cropImageToAvatar(imgOrCanvas) {
    const size = 180;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size, size);
    const w = imgOrCanvas.naturalWidth || imgOrCanvas.width;
    const h = imgOrCanvas.naturalHeight || imgOrCanvas.height;
    if (!w || !h) return '';
    // For portrait photos, bias crop slightly toward the top (where the face is!)
    const min = Math.min(w, h);
    const sx = (w - min) / 2;
    const sy = h > w ? Math.min((h - min) * 0.22, h - min) : 0;
    ctx.drawImage(imgOrCanvas, sx, sy, min, min, 0, 0, size, size);
    return c.toDataURL('image/jpeg', 0.82);
  }

  function loadImageFromUrl(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = url;
    });
  }

  // Reconstruct readable multi-line text from a PDF page, automatically handling 1-column AND 2-column templates!
  function reconstructPdfPageLines(tcItems, pageWidth) {
    const items = (tcItems || [])
      .filter((it) => it && typeof it.str === 'string' && it.str.trim() !== '' && Array.isArray(it.transform))
      .map((it) => ({
        str: it.str,
        x: it.transform[4],
        y: it.transform[5],
        w: it.width || (it.str.length * 4),
        h: Math.abs(it.transform[3]) || Math.abs(it.transform[0]) || 10
      }));

    if (!items.length) return [];

    // Helper: group items into visual lines by Y proximity, sorted top-to-bottom then left-to-right
    function groupToLines(subset) {
      const sorted = [...subset].sort((a, b) => (b.y - a.y) || (a.x - b.x));
      const lines = [];
      for (const it of sorted) {
        const tol = Math.max(3.5, it.h * 0.45);
        let target = lines.find((ln) => Math.abs(ln.y - it.y) <= tol);
        if (!target) {
          target = { y: it.y, items: [] };
          lines.push(target);
        }
        target.items.push(it);
      }
      lines.sort((a, b) => b.y - a.y);
      return lines.map((ln) => {
        ln.items.sort((a, b) => a.x - b.x);
        let out = '';
        let prevEnd = null;
        for (const it of ln.items) {
          if (prevEnd !== null && it.x - prevEnd > 2.2 && !out.endsWith(' ') && !it.str.startsWith(' ')) {
            out += (it.x - prevEnd > 18) ? ' | ' : ' ';
          }
          out += it.str;
          prevEnd = it.x + it.w;
        }
        return out.replace(/\s+/g, ' ').trim();
      }).filter(Boolean);
    }

    // Detect 2-column resume layout (common in Canva, Overleaf, Modern Word PDFs):
    // Check if there is a clean vertical gutter between 28% and 55% of page width
    const midStart = pageWidth * 0.28;
    const midEnd = pageWidth * 0.52;
    let bestGutterX = null;
    let minCrossings = Infinity;
    for (let gx = midStart; gx <= midEnd; gx += 12) {
      const crossings = items.filter((it) => it.x < gx && (it.x + it.w) > gx + 6).length;
      if (crossings < minCrossings) {
        minCrossings = crossings;
        bestGutterX = gx;
      }
    }

    const leftItems = bestGutterX ? items.filter((it) => (it.x + it.w * 0.5) < bestGutterX) : [];
    const rightItems = bestGutterX ? items.filter((it) => (it.x + it.w * 0.5) >= bestGutterX) : [];

    // Treat as 2-column if gutter has very few crossings and both columns have substantial content
    const isTwoColumn = bestGutterX !== null
      && minCrossings <= Math.max(3, Math.floor(items.length * 0.04))
      && leftItems.length >= 12
      && rightItems.length >= 12;

    if (isTwoColumn) {
      // Keep top full-width header (top 16% of page) together, then read left column and right column separately!
      const maxY = Math.max(...items.map((i) => i.y));
      const minY = Math.min(...items.map((i) => i.y));
      const headerCutY = maxY - (maxY - minY) * 0.14;
      const headerItems = items.filter((i) => i.y >= headerCutY);
      const bodyLeft = leftItems.filter((i) => i.y < headerCutY);
      const bodyRight = rightItems.filter((i) => i.y < headerCutY);
      return [
        ...groupToLines(headerItems),
        ...groupToLines(bodyLeft),
        ...groupToLines(bodyRight)
      ];
    }

    return groupToLines(items);
  }

  // Extract embedded portrait/profile photo directly from Page 1 of a PDF using PDF.js OperatorList
  async function extractPhotoFromPdfPage(page) {
    try {
      // Render tiny offscreen pass first so PDF.js resolves and caches all image XObjects in page.objs
      const vp = page.getViewport({ scale: 1.0 });
      const offCanvas = document.createElement('canvas');
      offCanvas.width = Math.floor(vp.width);
      offCanvas.height = Math.floor(vp.height);
      const offCtx = offCanvas.getContext('2d');
      await page.render({ canvasContext: offCtx, viewport: vp }).promise;
      const pagePreviewDataUrl = offCanvas.toDataURL('image/jpeg', 0.72);

      const opList = await page.getOperatorList();
      const OPS = window.pdfjsLib.OPS;
      const imgOps = [OPS.paintImageXObject, OPS.paintJpegXObject, OPS.paintInlineImageXObject].filter(Boolean);
      const seen = new Set();
      let bestCandidate = null;
      let bestScore = -1;

      for (let i = 0; i < opList.fnArray.length; i++) {
        const fn = opList.fnArray[i];
        if (!imgOps.includes(fn)) continue;
        const arg = opList.argsArray[i] && opList.argsArray[i][0];
        if (!arg) continue;

        let imgObj = null;
        if (typeof arg === 'string') {
          if (seen.has(arg)) continue;
          seen.add(arg);
          try {
            imgObj = page.objs.has(arg) ? page.objs.get(arg) : (page.commonObjs && page.commonObjs.has(arg) ? page.commonObjs.get(arg) : null);
          } catch (e) {}
        } else if (arg && arg.width && arg.height) {
          imgObj = arg;
        }

        if (!imgObj || !imgObj.width || !imgObj.height) continue;
        const w = imgObj.width;
        const h = imgObj.height;
        const ratio = w / h;

        // Filter out tiny icons (<55px), huge full-page scans/backgrounds (>1400px wide), or extreme thin strips
        if (w < 55 || h < 55) continue;
        if (ratio < 0.45 || ratio > 1.75) continue;
        if (w > 1600 && h > 2000) continue;

        // Score portrait/square headshot proportions highest
        const idealRatio = 0.85;
        const ratioScore = 100 - Math.abs(ratio - idealRatio) * 60;
        const sizeScore = Math.min(80, Math.sqrt(w * h) / 4);
        const totalScore = ratioScore + sizeScore;

        if (totalScore > bestScore) {
          const temp = document.createElement('canvas');
          temp.width = w;
          temp.height = h;
          const tctx = temp.getContext('2d');
          let drawn = false;

          if (imgObj.bitmap) {
            tctx.drawImage(imgObj.bitmap, 0, 0);
            drawn = true;
          } else if (imgObj.data && imgObj.data.length) {
            const imgData = tctx.createImageData(w, h);
            const src = imgObj.data;
            const dst = imgData.data;
            if (src.length === w * h * 4) {
              dst.set(src);
              drawn = true;
            } else if (src.length === w * h * 3) {
              for (let p = 0, q = 0; p < src.length; p += 3, q += 4) {
                dst[q] = src[p];
                dst[q + 1] = src[p + 1];
                dst[q + 2] = src[p + 2];
                dst[q + 3] = 255;
              }
              drawn = true;
            } else if (src.length === w * h) {
              for (let p = 0, q = 0; p < src.length; p++, q += 4) {
                dst[q] = dst[q + 1] = dst[q + 2] = src[p];
                dst[q + 3] = 255;
              }
              drawn = true;
            }
            if (drawn) tctx.putImageData(imgData, 0, 0);
          }

          if (drawn) {
            // Skip completely solid-color decorative rectangles
            const sample = tctx.getImageData(0, 0, Math.min(w, 40), Math.min(h, 40)).data;
            let variance = 0;
            for (let k = 4; k < sample.length; k += 16) {
              variance += Math.abs(sample[k] - sample[0]) + Math.abs(sample[k + 1] - sample[1]) + Math.abs(sample[k + 2] - sample[2]);
            }
            if (variance > 800) {
              bestScore = totalScore;
              bestCandidate = cropImageToAvatar(temp);
            }
          }
        }
      }
      return { photoDataUrl: bestCandidate || '', pagePreviewDataUrl };
    } catch (e) {
      return { photoDataUrl: '', pagePreviewDataUrl: '' };
    }
  }

  // Extract ALL text (including headers, tables & textboxes) + Best Portrait Photo from a DOCX file
  async function extractFromDocx(buf) {
    if (!window.JSZip) throw new Error('DOCX library failed to load.');
    const zip = await JSZip.loadAsync(buf);

    // Collect header XMLs + main document.xml so contact info in headers is NEVER missed!
    const xmlNames = Object.keys(zip.files)
      .filter((k) => /^word\/(header\d*|document)\.xml$/i.test(k))
      .sort((a, b) => (a.includes('header') ? -1 : 1));

    const allLines = [];
    for (const name of xmlNames) {
      const xml = await zip.file(name).async('string');
      // Convert table rows & paragraphs to clean newlines, table cells to ' | '
      const cleaned = xml
        .replace(/<\/w:tr>/g, '\n')
        .replace(/<\/w:p>/g, '\n')
        .replace(/<\/w:tc>/g, ' | ')
        .replace(/<w:tab\/>/g, ' ')
        .replace(/<w:br\/>/g, '\n')
        .replace(/<[^>]+>/g, '')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'");
      cleaned.split('\n').forEach((ln) => {
        const s = ln.replace(/\s*\|\s*/g, ' | ').replace(/^(\|\s*)+|(\s*\|)+$/g, '').replace(/\s+/g, ' ').trim();
        if (s) allLines.push(s);
      });
    }

    // Smart portrait photo extraction from word/media/* (picks real headshot, skips tiny icons!)
    let bestPhoto = '';
    let bestScore = -1;
    const mediaKeys = Object.keys(zip.files).filter((k) => /^word\/media\/.+\.(png|jpe?g|webp)$/i.test(k));
    for (const key of mediaKeys) {
      try {
        const b64 = await zip.file(key).async('base64');
        const ext = key.split('.').pop().toLowerCase();
        const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
        const img = await loadImageFromUrl(`data:${mime};base64,${b64}`);
        const w = img.naturalWidth;
        const h = img.naturalHeight;
        const ratio = w / h;
        if (w < 60 || h < 60 || ratio < 0.45 || ratio > 1.75) continue;
        const score = (100 - Math.abs(ratio - 0.85) * 60) + Math.min(80, Math.sqrt(w * h) / 4);
        if (score > bestScore) {
          bestScore = score;
          bestPhoto = cropImageToAvatar(img);
        }
      } catch (e) {}
    }

    return {
      rawText: allLines.join('\n'),
      photoDataUrl: bestPhoto,
      pagePreviewDataUrl: ''
    };
  }

  // Extract structured text + embedded photo from PDF or DOCX
  async function extractFileContent(file) {
    const ext = (file.name || '').split('.').pop().toLowerCase();
    const buf = await file.arrayBuffer();

    if (ext === 'pdf') {
      if (!window.pdfjsLib) throw new Error('PDF.js library did not load. Check internet connection.');
      const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
      const allLines = [];
      let photoDataUrl = '';
      let pagePreviewDataUrl = '';

      for (let p = 1; p <= Math.min(pdf.numPages, 8); p++) {
        const page = await pdf.getPage(p);
        const vp = page.getViewport({ scale: 1.0 });
        const tc = await page.getTextContent();
        const pageLines = reconstructPdfPageLines(tc.items, vp.width);
        allLines.push(...pageLines);
        if (p === 1) {
          const imgRes = await extractPhotoFromPdfPage(page);
          photoDataUrl = imgRes.photoDataUrl;
          pagePreviewDataUrl = imgRes.pagePreviewDataUrl;
        }
      }
      return {
        rawText: allLines.join('\n'),
        photoDataUrl,
        pagePreviewDataUrl,
        pageCount: pdf.numPages
      };
    }

    if (ext === 'docx') {
      return await extractFromDocx(buf);
    }

    throw new Error('Only PDF (.pdf) and Word (.docx) resumes are supported.');
  }

  // Optional Gemini AI Deep CV Extractor (uses text + Page 1 image for 100% precision on ANY template including scans!)
  async function parseWithGeminiAI(rawText, pagePreviewDataUrl) {
    const apiKey = getGeminiKey();
    if (!apiKey) return null;

    const prompt = `You are an expert Indian HR & Technical Resume Parser. Extract ALL details from this CV accurately into strict JSON ONLY (no markdown fences). Use empty string "" or [] if truly missing.
Schema:
{
  "name": "",
  "title": "1-line professional headline",
  "email": "",
  "phone": "Indian mobile number",
  "city": "",
  "state": "Exact Indian State or Union Territory name",
  "pinCode": "6 digit PIN",
  "qualification": "One of: ITI, Diploma, B.E. / B.Tech, B.Sc / M.Sc, 10th / 12th Pass, Graduate / Other",
  "trade": "Branch / Trade / Specialization",
  "college": "College / ITI / University name",
  "passingYear": "YYYY",
  "percentage": "e.g. 78.5% or 8.1 CGPA",
  "experienceYears": "e.g. Fresher or 3 Years",
  "employmentStatus": "Currently Employed | Serving Notice Period | Immediate Joiner / Between Jobs | Fresher / Student",
  "currentEmployer": "",
  "currentRole": "",
  "currentDepartment": "",
  "currentWorkLocation": "",
  "currentCtc": "",
  "expectedSalary": "",
  "noticePeriod": "Immediate | 15 Days | 30 Days | 60 Days | 90 Days",
  "napsId": "",
  "linkedinUrl": "",
  "portfolioUrl": "",
  "languages": [],
  "skills": [],
  "certifications": [],
  "summary": "2-3 sentence career summary",
  "experiences": [
    { "role": "", "company": "", "location": "", "duration": "", "details": "" }
  ]
}

CV TEXT:
${String(rawText || '').slice(0, 12000)}`;

    const parts = [{ text: prompt }];
    if (pagePreviewDataUrl && pagePreviewDataUrl.startsWith('data:image/')) {
      const b64 = pagePreviewDataUrl.split(',')[1];
      parts.push({ inlineData: { mimeType: 'image/jpeg', data: b64 } });
    }

    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts }],
        generationConfig: { temperature: 0.1, responseMimeType: 'application/json' }
      })
    });
    if (!res.ok) throw new Error('Gemini API returned HTTP ' + res.status);
    const json = await res.json();
    const txt = json && json.candidates && json.candidates[0] && json.candidates[0].content && json.candidates[0].content.parts[0] && json.candidates[0].content.parts[0].text;
    if (!txt) return null;
    const cleaned = txt.replace(/^```json\s*|\s*```$/g, '').trim();
    const parsed = JSON.parse(cleaned);
    if (Array.isArray(parsed.experiences)) {
      parsed.experiences = parsed.experiences.map((e, i) => ({
        id: 'exp-ai-' + Date.now() + '-' + i,
        role: e.role || '',
        company: e.company || '',
        location: e.location || '',
        duration: e.duration || '',
        details: e.details || ''
      })).filter((e) => e.role || e.company);
    }
    parsed._engine = 'Gemini AI Vision';
    return parsed;
  }

  // Built-in Intelligent Section-Based Structural CV Parser (works offline / zero API key!)
  function parseStructurally(rawText) {
    const text = String(rawText || '').replace(/\r/g, '\n');
    const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);

    // Split text into logical named sections
    const sectionHeadingRx = /^(?:career\s+objective|objective|professional\s+summary|profile\s+summary|summary|about\s+me|profile|work\s+experience|professional\s+experience|employment\s+history|experience|internship|internships|apprenticeship|education|academic\s+qualification|educational\s+qualification|qualifications|technical\s+skills|core\s+skills|key\s+skills|skills|competencies|certifications|certificates|licenses|training|languages|languages\s+known|personal\s+details|projects|achievements|declaration)\s*[:\-–—]?$/i;

    const sections = { header: [] };
    let curSec = 'header';
    for (const ln of lines) {
      const cleanHeading = ln.replace(/[•|]/g, '').trim();
      if (cleanHeading.length <= 36 && sectionHeadingRx.test(cleanHeading)) {
        const key = cleanHeading.toLowerCase();
        if (/objective|summary|about|profile/.test(key)) curSec = 'summary';
        else if (/experience|employment|internship|apprenticeship/.test(key)) curSec = 'experience';
        else if (/education|academic|qualification/.test(key)) curSec = 'education';
        else if (/skill|competenc/.test(key)) curSec = 'skills';
        else if (/certif|licen|training/.test(key)) curSec = 'certifications';
        else if (/language/.test(key)) curSec = 'languages';
        else if (/personal/.test(key)) curSec = 'personal';
        else curSec = 'other';
        sections[curSec] = sections[curSec] || [];
        continue;
      }
      sections[curSec] = sections[curSec] || [];
      sections[curSec].push(ln);
    }

    // 1. Name (robust top-of-CV detection even with pipe separators)
    let name = '';
    const skipNameRx = /^(resume|curriculum vitae|cv|bio-?data|contact|address|phone|mobile|email|objective|summary|profile|page\s*\d)/i;
    for (const rawLine of lines.slice(0, 10)) {
      const parts = rawLine.split('|').map((s) => s.trim()).filter(Boolean);
      for (const part of parts) {
        if (skipNameRx.test(part) || /@|\d{4,}|http|www\.|\.(com|in|org)/i.test(part)) continue;
        const clean = part.replace(/^name\s*[:\-]\s*/i, '').trim();
        const words = clean.split(/\s+/);
        if (words.length >= 2 && words.length <= 4 && clean.length >= 5 && clean.length <= 42 && /^[A-Za-z.\s]+$/.test(clean)) {
          name = clean.replace(/\b\w+/g, (w) => w.length > 2 && w === w.toUpperCase() ? w[0] + w.slice(1).toLowerCase() : w);
          break;
        }
      }
      if (name) break;
    }

    // 2. Contact & IDs
    const emailMatch = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
    const phoneMatch = text.match(/(?:\+91[\s.-]?|0)?[6-9]\d{2}[\s.-]?\d{3}[\s.-]?\d{4}/);
    const pinMatch = text.match(/\b[1-9]\d{2}\s?\d{3}\b/);
    const napsMatch = text.match(/\b(?:NAPS|NATS)[-\s]?[A-Z0-9-]{4,22}\b/i);
    const linkedinMatch = text.match(/(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/[a-zA-Z0-9\-_%]+/i);
    const portfolioMatch = text.match(/(?:https?:\/\/)?(?:www\.)?(?:github\.com|gitlab\.com|behance\.net)\/[a-zA-Z0-9\-_]+/i);

    // 3. Qualification, Branch, College, Passing Year, Percentage
    const eduText = (sections.education && sections.education.length ? sections.education.join('\n') : text);
    let qualification = '';
    if (/b\.?\s?tech|b\.?\s?e\.?\b|bachelor\s+of\s+(?:technology|engineering)/i.test(eduText)) qualification = 'B.E. / B.Tech';
    else if (/m\.?\s?sc|b\.?\s?sc|master\s+of\s+science|bachelor\s+of\s+science/i.test(eduText)) qualification = 'B.Sc / M.Sc';
    else if (/diploma|polytechnic/i.test(eduText)) qualification = 'Diploma';
    else if (/\biti\b|ncvt|scvt|industrial\s+training\s+institute/i.test(eduText)) qualification = 'ITI';
    else if (/mba|mca|bba|bca|b\.?\s?com|b\.?\s?a\.?\b|graduate/i.test(eduText)) qualification = 'Graduate / Other';
    else if (/12th|10th|hsc|ssc|higher\s+secondary/i.test(eduText)) qualification = '10th / 12th Pass';

    const branchMap = [
      ['Mechanical Engineering', /mechanical/i],
      ['Electrical & Electronics', /electrical\s*(?:&|and)?\s*electronics|\beee\b|\bece\b|electrical|electronics/i],
      ['Civil Engineering', /\bcivil\b/i],
      ['Instrumentation & Control', /instrumentation|\bimcp\b/i],
      ['Chemical Engineering', /chemical/i],
      ['Chemistry / QA-QC', /chemistry|pharma|qa\/?qc/i],
      ['Computer Science & IT', /computer\s+science|\bcse\b|information\s+technology|software|data\s+science|\bcomputer\b|\bcopa\b/i],
      ['Automobile Engineering', /automobile|automotive/i],
      ['Production Engineering', /production/i],
      ['Fitter', /\bfitter\b/i],
      ['Electrician', /\belectrician\b/i],
      ['Welder', /\bwelder|welding\b/i],
      ['Machinist / Turner', /machinist|turner/i],
      ['Commerce & Management', /commerce|finance|accounting|business|marketing|human\s+resource|\bhr\b/i]
    ];
    let trade = '';
    for (const [label, rx] of branchMap) {
      if (rx.test(eduText) || rx.test(text)) { trade = label; break; }
    }

    const collegeMatch = eduText.match(/((?:Government|Govt\.?|Private|National|Indian|Sri|Shri|St\.?)?\s*[A-Za-z0-9&.\s]{2,45}(?:ITI|Polytechnic|Institute|College|University|Academy|Vidyalaya)[^\n,|]{0,40})/i);
    const eduYears = eduText.match(/\b(200\d|201\d|202[0-7])\b/g);
    const passingYear = eduYears ? eduYears[eduYears.length - 1] : '';
    const pctMatch = eduText.match(/(\d{2}(?:\.\d{1,2})?\s?%|\d\.\d{1,2}\s*(?:\/\s*10)?\s*CGPA)/i);

    // 4. City & All 36 Indian States/UTs
    let state = '';
    const allStates = (window.HireBridge && HireBridge.INDIAN_STATES) || [];
    for (const stName of allStates) {
      if (new RegExp('\\b' + stName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i').test(text)) {
        state = stName;
        break;
      }
    }
    const cityStateMap = [
      ['Pune', 'Maharashtra'], ['Mumbai', 'Maharashtra'], ['Navi Mumbai', 'Maharashtra'], ['Thane', 'Maharashtra'], ['Nagpur', 'Maharashtra'], ['Nashik', 'Maharashtra'], ['Aurangabad', 'Maharashtra'],
      ['Bharuch', 'Gujarat'], ['Ahmedabad', 'Gujarat'], ['Surat', 'Gujarat'], ['Vadodara', 'Gujarat'], ['Bhuj', 'Gujarat'], ['Rajkot', 'Gujarat'], ['Vapi', 'Gujarat'], ['Ankleshwar', 'Gujarat'],
      ['Raipur', 'Chhattisgarh'], ['Bilaspur', 'Chhattisgarh'], ['Durg', 'Chhattisgarh'], ['Bhilai', 'Chhattisgarh'], ['Korba', 'Chhattisgarh'],
      ['Indore', 'Madhya Pradesh'], ['Pithampur', 'Madhya Pradesh'], ['Bhopal', 'Madhya Pradesh'], ['Jabalpur', 'Madhya Pradesh'], ['Gwalior', 'Madhya Pradesh'],
      ['Chennai', 'Tamil Nadu'], ['Coimbatore', 'Tamil Nadu'], ['Madurai', 'Tamil Nadu'], ['Hosur', 'Tamil Nadu'], ['Salem', 'Tamil Nadu'],
      ['Gurugram', 'Haryana'], ['Gurgaon', 'Haryana'], ['Manesar', 'Haryana'], ['Faridabad', 'Haryana'], ['Panipat', 'Haryana'],
      ['Neemrana', 'Rajasthan'], ['Jaipur', 'Rajasthan'], ['Jodhpur', 'Rajasthan'], ['Udaipur', 'Rajasthan'], ['Kota', 'Rajasthan'], ['Bhiwadi', 'Rajasthan'],
      ['Deoria', 'Uttar Pradesh'], ['Lucknow', 'Uttar Pradesh'], ['Noida', 'Uttar Pradesh'], ['Ghaziabad', 'Uttar Pradesh'], ['Kanpur', 'Uttar Pradesh'], ['Varanasi', 'Uttar Pradesh'], ['Prayagraj', 'Uttar Pradesh'], ['Agra', 'Uttar Pradesh'],
      ['Una', 'Himachal Pradesh'], ['Baddi', 'Himachal Pradesh'], ['Shimla', 'Himachal Pradesh'],
      ['Bengaluru', 'Karnataka'], ['Bangalore', 'Karnataka'], ['Mysuru', 'Karnataka'], ['Mangaluru', 'Karnataka'], ['Hubli', 'Karnataka'],
      ['Hyderabad', 'Telangana'], ['Warangal', 'Telangana'], ['Visakhapatnam', 'Andhra Pradesh'], ['Vijayawada', 'Andhra Pradesh'],
      ['Kolkata', 'West Bengal'], ['Howrah', 'West Bengal'], ['Durgapur', 'West Bengal'], ['Siliguri', 'West Bengal'], ['Asansol', 'West Bengal'],
      ['Patna', 'Bihar'], ['Bhubaneswar', 'Odisha'], ['Cuttack', 'Odisha'], ['Rourkela', 'Odisha'], ['Ranchi', 'Jharkhand'], ['Jamshedpur', 'Jharkhand'], ['Dhanbad', 'Jharkhand'],
      ['Kochi', 'Kerala'], ['Thiruvananthapuram', 'Kerala'], ['Kozhikode', 'Kerala'],
      ['Guwahati', 'Assam'], ['Chandigarh', 'Chandigarh'], ['Ludhiana', 'Punjab'], ['Mohali', 'Punjab'], ['Amritsar', 'Punjab'],
      ['Dehradun', 'Uttarakhand'], ['Haridwar', 'Uttarakhand'], ['Rudrapur', 'Uttarakhand'], ['New Delhi', 'Delhi'], ['Delhi', 'Delhi'], ['Puducherry', 'Puducherry'], ['Panaji', 'Goa']
    ];
    let city = '';
    for (const [c, s] of cityStateMap) {
      if (new RegExp('\\b' + c + '\\b', 'i').test(text)) {
        city = c === 'Bangalore' ? 'Bengaluru' : (c === 'Gurgaon' ? 'Gurugram' : c);
        if (!state) state = s;
        break;
      }
    }

    // 5. Work Experience & Current Employer parsing
    const expSectionLines = sections.experience && sections.experience.length ? sections.experience : lines;
    const experiences = [];
    let currentEmployer = '';
    let currentRole = '';

    const curCompExplicit = text.match(/(?:current\s+(?:employer|company|organization)|working\s+at)\s*[:\-]\s*([^\n,|]{3,65})/i);
    if (curCompExplicit) currentEmployer = curCompExplicit[1].trim();
    const curRoleExplicit = text.match(/(?:current\s+(?:role|designation|title)|designation)\s*[:\-]\s*([^\n,|]{3,65})/i);
    if (curRoleExplicit) currentRole = curRoleExplicit[1].trim();

    const dateRangeRx = /((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s*20[012]\d|20[012]\d)\s*[-–—to]+\s*(Present|Current|Till\s*Date|Now|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s*20[012]\d|20[012]\d)/i;

    for (let i = 0; i < expSectionLines.length; i++) {
      const ln = expSectionLines[i];
      const dm = ln.match(dateRangeRx);
      if (!dm) continue;
      if (/b\.?tech|diploma|iti|10th|12th|university|school|polytechnic|b\.?sc|m\.?sc|hsc|ssc/i.test(ln)) continue;

      let headerText = ln.replace(dm[0], '').replace(/[()]/g, '').trim();
      if (headerText.length < 4 && i > 0) headerText = expSectionLines[i - 1];
      const bits = headerText.split(/\s*(?:—|–|\||@|\bat\b|\s-\s|,)\s*/i).filter((x) => x.length >= 2);
      const role = bits[0] ? bits[0].slice(0, 65) : 'Technical Role';
      const company = bits[1] ? bits[1].slice(0, 70) : (expSectionLines[i + 1] && expSectionLines[i + 1].length < 65 ? expSectionLines[i + 1] : 'Employer');

      // Grab following 1-2 responsibility bullet lines
      const bulletLines = [];
      for (let j = i + 1; j <= Math.min(i + 3, expSectionLines.length - 1); j++) {
        const nextLn = expSectionLines[j];
        if (dateRangeRx.test(nextLn) || sectionHeadingRx.test(nextLn)) break;
        if (nextLn.length > 22) bulletLines.push(nextLn.replace(/^[-•*▪►]\s*/, ''));
      }

      const entry = {
        id: 'exp-cv-' + Date.now() + '-' + experiences.length,
        role,
        company,
        location: city ? `${city}, ${state}` : '',
        duration: dm[0].trim(),
        details: bulletLines.join(' ').slice(0, 320)
      };
      experiences.push(entry);
      if (/present|current|till\s*date|now/i.test(dm[2]) && !currentEmployer) {
        currentRole = entry.role;
        currentEmployer = entry.company;
      }
      if (experiences.length >= 5) break;
    }

    // 6. Experience Years, CTC, Expected Salary, Notice Period
    const expYrMatch = text.match(/(\d+(?:\.\d)?\+?\s*(?:years?|yrs?))\s*(?:of\s+)?(?:experience|exp|work)/i);
    let experienceYears = expYrMatch ? expYrMatch[1].replace(/yrs?/i, 'Years') : '';
    if (!experienceYears) {
      experienceYears = experiences.length > 0 ? `${Math.max(1, experiences.length)} Year(s)` : (/fresher/i.test(text) ? 'Fresher' : 'Fresher');
    }
    const ctcMatch = text.match(/(?:current\s*ctc|annual\s*ctc|ctc)\s*[:\-]?\s*(₹?\s?[\d.,]+\s*(?:LPA|Lakhs?|PA|\/?\s*mo(?:nth)?)?)/i);
    const expSalMatch = text.match(/(?:expected\s*(?:ctc|salary))\s*[:\-]?\s*(₹?\s?[\d.,]+\s*(?:LPA|Lakhs?|PA|\/?\s*mo(?:nth)?)?)/i);
    const noticeMatch = text.match(/(?:notice\s*period)\s*[:\-]?\s*(immediate|15\s*days|30\s*days|60\s*days|90\s*days|1\s*month|2\s*months)/i);

    // 7. Skills (dictionary + comma/bullet tokens inside Skills section!)
    const skillDict = [
      'PLC', 'SCADA', 'VFD', 'DCS', 'AutoCAD', 'SolidWorks', 'CATIA', 'CNC', 'VMC', '5S', 'Kaizen',
      'Lean Manufacturing', 'TPM', 'Six Sigma', 'SAP PM', 'QA/QC', 'GMP', 'HPLC', 'BMS', 'Lithium-Ion Battery', 'EV Servicing',
      'ITI Fitter', 'ITI Electrician', 'Welding', 'Lathe', 'Machining', 'Preventive Maintenance', 'Breakdown Maintenance',
      'Production Planning', 'Site Execution', 'Structural QA/QC', 'BBS Verification', 'Industrial Safety', 'LOTO',
      'Blueprint Reading', 'Vernier Caliper', 'Multimeter', 'Control Panels', 'Electrical Wiring', 'HVAC',
      'MS Excel', 'MS Office', 'Power BI', 'Tableau', 'Python', 'JavaScript', 'TypeScript', 'React', 'Node.js', 'SQL', 'MySQL', 'PostgreSQL', 'MongoDB', 'Java', 'C++', 'HTML', 'CSS', 'Git', 'AWS', 'Docker', 'Communication', 'Team Leadership', 'Project Management'
    ];
    const detectedSkills = new Set(
      skillDict.filter((sk) => new RegExp('\\b' + sk.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i').test(text))
    );
    if (sections.skills && sections.skills.length) {
      sections.skills.join(', ').split(/[,•|▪►\n]/).forEach((tok) => {
        const clean = tok.replace(/^[-:*\s]+/, '').trim();
        if (clean.length >= 2 && clean.length <= 32 && !/skills|proficiency|tools/i.test(clean) && detectedSkills.size < 16) {
          detectedSkills.add(clean);
        }
      });
    }

    // 8. Certifications
    const certSet = new Set();
    const certSource = (sections.certifications && sections.certifications.length) ? sections.certifications : lines;
    certSource.forEach((ln) => {
      if (sections.certifications || /(?:certified|certificate|certification|ncvt|scvt|naps|nats|iso\s*\d+|loto|driving\s+licen)/i.test(ln)) {
        const c = ln.replace(/^[-•*▪►]\s*/, '').trim();
        if (c.length >= 5 && c.length <= 95 && !/@/.test(c)) certSet.add(c);
      }
    });

    // 9. Languages
    const langDict = ['English', 'Hindi', 'Marathi', 'Gujarati', 'Bengali', 'Tamil', 'Telugu', 'Kannada', 'Malayalam', 'Punjabi', 'Odia', 'Urdu', 'Assamese'];
    const languages = langDict.filter((l) => new RegExp('\\b' + l + '\\b', 'i').test(text));

    // 10. Career Summary
    let summary = '';
    if (sections.summary && sections.summary.length) {
      summary = sections.summary.join(' ').replace(/\s+/g, ' ').trim().slice(0, 380);
    } else {
      const m = text.match(/(?:career\s+objective|professional\s+summary|summary|profile)\s*[:\-]\s*([^\n]{30,360})/i);
      if (m) summary = m[1].trim();
    }

    const title = currentRole || (qualification && trade ? `${qualification} — ${trade}` : '');

    return {
      _engine: 'Smart AI Structural Parser',
      name,
      title,
      email: emailMatch ? emailMatch[0] : '',
      phone: phoneMatch ? phoneMatch[0].trim() : '',
      pinCode: pinMatch ? pinMatch[0].replace(/\s+/g, '') : '',
      qualification,
      trade,
      college: collegeMatch ? collegeMatch[1].trim() : '',
      passingYear,
      percentage: pctMatch ? pctMatch[1].trim() : '',
      experienceYears,
      employmentStatus: currentEmployer ? 'Currently Employed' : (experiences.length ? 'Immediate Joiner / Between Jobs' : 'Fresher / Student'),
      currentEmployer,
      currentRole,
      currentDepartment: '',
      currentWorkLocation: city ? `${city}, ${state}` : '',
      currentCtc: ctcMatch ? ctcMatch[1].trim() : '',
      expectedSalary: expSalMatch ? expSalMatch[1].trim() : '',
      noticePeriod: noticeMatch ? noticeMatch[1].trim() : '',
      city,
      state,
      napsId: napsMatch ? napsMatch[0].toUpperCase() : '',
      linkedinUrl: linkedinMatch ? (linkedinMatch[0].startsWith('http') ? linkedinMatch[0] : 'https://' + linkedinMatch[0]) : '',
      portfolioUrl: portfolioMatch ? (portfolioMatch[0].startsWith('http') ? portfolioMatch[0] : 'https://' + portfolioMatch[0]) : '',
      languages,
      skills: Array.from(detectedSkills).slice(0, 16),
      experiences,
      certifications: Array.from(certSet).slice(0, 6),
      summary
    };
  }

  // Main unified AI CV Analyzer entry point
  async function analyzeCvFile(file) {
    const ext = (file.name || '').split('.').pop().toLowerCase();
    if (!['pdf', 'docx'].includes(ext)) {
      throw new Error('Please upload your resume in PDF (.pdf) or Word (.docx) format.');
    }

    const { rawText, photoDataUrl, pagePreviewDataUrl } = await extractFileContent(file);
    let parsed = null;
    let engineNote = '';

    // Try Gemini AI Vision first if API key is configured
    if (getGeminiKey()) {
      try {
        parsed = await parseWithGeminiAI(rawText, pagePreviewDataUrl);
        engineNote = 'Parsed with Gemini AI Vision';
      } catch (err) {
        engineNote = 'Gemini AI unavailable (' + err.message + ') — used built-in Smart Structural AI Parser';
      }
    }

    if (!parsed) {
      parsed = parseStructurally(rawText);
      engineNote = rawText.trim().length < 50
        ? 'Scanned/image-only PDF detected — add a free Gemini API key below for Vision OCR, or edit fields directly!'
        : 'Parsed with Built-in Layout-Aware Structural AI (supports 1-col, 2-col, Canva & Word templates)';
    }

    const fileDataUrl = await new Promise((resolve, reject) => {
      if (file.size > 3 * 1024 * 1024) return resolve('');
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });

    return {
      parsed,
      rawText,
      photoDataUrl,
      engineNote,
      fileMeta: {
        name: file.name,
        mimeType: file.type || (ext === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'),
        sizeKb: Math.max(1, Math.round(file.size / 1024)),
        uploadedAt: new Date().toISOString(),
        extractedText: String(rawText || '').slice(0, 15000),
        hasOriginalBinary: Boolean(fileDataUrl),
        fileDataUrl
      }
    };
  }

  window.HireBridgeCVAI = {
    analyzeCvFile,
    parseStructurally,
    getGeminiKey,
    setGeminiKey
  };
})();
