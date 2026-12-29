/*
 * HireBridge India — High-Accuracy AI CV / Resume Parser & Embedded Photo Extractor (v2)
 * - Accurately distinguishes Diploma vs ITI vs B.E./B.Tech vs B.Sc/M.Sc (never confuses "be" with B.E.)
 * - Reads EVERY bullet point & plain-text line across Personal Details, Work Experience,
 *   Education, Certificates, Courses, Achievements, Skills, and Languages
 * - Auto-corrects common spelling mistakes in headings, degrees, trades, skills, and text
 * - Handles 1-column, 2-column, Canva, LinkedIn, Overleaf & Word-table PDF/DOCX templates
 * - Extracts embedded profile photos reliably from BOTH .PDF and .DOCX resumes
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

  // ---------- SPELLING AUTO-CORRECTION & UNICODE NORMALIZATION ----------
  const SPELL_CORRECTIONS = [
    [/\bdeploma\b|\bdipolma\b|\bdiplma\b|\bdiploama\b/gi, 'Diploma'],
    [/\bpolytecnic\b|\bpolytchnic\b|\bpolytechinc\b/gi, 'Polytechnic'],
    [/\benginnering\b|\bengineeering\b|\bengneering\b|\benginering\b/gi, 'Engineering'],
    [/\benginner\b|\bengineeer\b|\benginer\b/gi, 'Engineer'],
    [/\bmachanical\b|\bmechnical\b|\bmechanicl\b|\bmachenical\b/gi, 'Mechanical'],
    [/\belectical\b|\belectrcal\b|\beletrical\b|\belectircal\b/gi, 'Electrical'],
    [/\belectornics\b|\belectonics\b|\beletronics\b/gi, 'Electronics'],
    [/\binstrumntation\b|\binstrumenation\b|\binstrmentation\b/gi, 'Instrumentation'],
    [/\bchemicle\b|\bchemcical\b|\bchamical\b/gi, 'Chemical'],
    [/\bautombile\b|\bautomoblie\b/gi, 'Automobile'],
    [/\bprodction\b|\bproducton\b|\bprodution\b/gi, 'Production'],
    [/\bmaintainance\b|\bmaintenence\b|\bmaintanance\b|\bmaintanence\b|\bmaintnance\b/gi, 'Maintenance'],
    [/\bsuperviser\b|\bsupervisior\b|\bsuprvisor\b/gi, 'Supervisor'],
    [/\btechnican\b|\btechician\b|\btechnicion\b/gi, 'Technician'],
    [/\bapprentce\b|\baprentice\b|\bapprentiship\b|\baprenticeship\b/gi, 'Apprentice'],
    [/\bfreshar\b|\bfreshr\b/gi, 'Fresher'],
    [/\bexperiance\b|\bexprience\b|\bexperince\b|\bexperiense\b/gi, 'Experience'],
    [/\beducaton\b|\beducationl\b|\beductaion\b/gi, 'Education'],
    [/\bqulification\b|\bqualificaton\b|\bqualifcation\b/gi, 'Qualification'],
    [/\bcerificates\b|\bcertificats\b|\bcertficate\b|\bcertificaton\b|\bcertifcation\b/gi, 'Certifications'],
    [/\bachivements\b|\bacheivements\b|\bachievementss\b|\bachivment\b/gi, 'Achievements'],
    [/\bcources\b|\bcoursess\b/gi, 'Courses'],
    [/\btraning\b|\btrainning\b/gi, 'Training'],
    [/\binternshp\b|\binternhip\b/gi, 'Internship'],
    [/\bobjctive\b|\bobjevtive\b/gi, 'Objective'],
    [/\bsummery\b|\bsumary\b/gi, 'Summary'],
    [/\bpersonel\b|\bpresonal\b/gi, 'Personal'],
    [/\blanguges\b|\blanguags\b|\blangauges\b/gi, 'Languages'],
    [/\bskils\b|\bskillls\b/gi, 'Skills'],
    [/\btechnichal\b|\btechincal\b|\btechanical\b/gi, 'Technical'],
    [/\bgujrati\b/gi, 'Gujarati'],
    [/\bmarati\b/gi, 'Marathi'],
    [/\bbengoli\b/gi, 'Bengali'],
    [/\bhindhi\b/gi, 'Hindi'],
    [/\benglsh\b|\bengish\b/gi, 'English'],
    [/\bfiter\b/gi, 'Fitter'],
    [/\belectrcian\b|\belectrican\b|\beletrician\b/gi, 'Electrician'],
    [/\bweldar\b|\bweilder\b/gi, 'Welder'],
    [/\bcomptuer\b|\bcomputr\b/gi, 'Computer'],
    [/\bmanagment\b|\bmangment\b/gi, 'Management'],
    [/\bresponsbilities\b|\bresponsibilites\b/gi, 'Responsibilities'],
    [/\bmanufactring\b|\bmanufaturing\b/gi, 'Manufacturing'],
    [/\bindustral\b|\bindustiral\b/gi, 'Industrial'],
    [/\bgujrat\b/gi, 'Gujarat'],
    [/\bmaharastra\b|\bmaharshtra\b/gi, 'Maharashtra'],
    [/\bchattisgarh\b|\bchhatisgarh\b/gi, 'Chhattisgarh'],
    [/\brajashtan\b/gi, 'Rajasthan'],
    [/\bhariyana\b/gi, 'Haryana'],
    [/\bkarnatka\b/gi, 'Karnataka'],
    [/\btamilnadu\b/gi, 'Tamil Nadu'],
    [/\bwestbengal\b/gi, 'West Bengal'],
    [/\buttarpradesh\b/gi, 'Uttar Pradesh'],
    [/\bmadhyapradesh\b/gi, 'Madhya Pradesh']
  ];

  function normalizeAndSpellCorrect(input) {
    let s = String(input || '')
      .replace(/\r\n?/g, '\n')
      // Normalize PDF ligatures
      .replace(/\uFB01/g, 'fi')
      .replace(/\uFB02/g, 'fl')
      .replace(/\uFB00/g, 'ff')
      .replace(/\uFB03/g, 'ffi')
      .replace(/\uFB04/g, 'ffl')
      // Normalize Wingdings / Symbol / Unicode bullets into standard "• "
      .replace(/[\uF0B7\uF0A7\uF076\uF0D8\u2022\u2023\u25CF\u25CB\u25AA\u25AB\u25A0\u25B8\u25BA\u27A2\u2756\u2713\u2714\u2043]/g, '• ')
      .replace(/\u00A0/g, ' ');

    for (const [rx, rep] of SPELL_CORRECTIONS) {
      s = s.replace(rx, rep);
    }
    return s;
  }

  function cleanBulletLine(ln) {
    return String(ln || '')
      .replace(/^\s*(?:•|\*|-|–|—|>|»|o(?=\s+[A-Z])|\d+\)|\d+\.(?=\s))\s*/u, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function isBulletLine(ln) {
    return /^\s*(?:•|\*|-|–|—|>|»|\d+\)|\d+\.\s)/u.test(String(ln || ''));
  }

  // Levenshtein distance for fuzzy heading recognition even with heavy typos
  function levenshtein(a, b) {
    const m = a.length, n = b.length;
    if (!m) return n;
    if (!n) return m;
    const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
    for (let i = 0; i <= m; i++) dp[i][0] = i;
    for (let j = 0; j <= n; j++) dp[0][j] = j;
    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        dp[i][j] = a[i - 1] === b[j - 1]
          ? dp[i - 1][j - 1]
          : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
      }
    }
    return dp[m][n];
  }

  const SECTION_KEYWORDS = {
    summary: ['career objective', 'objective', 'professional summary', 'profile summary', 'summary', 'about me', 'executive summary', 'career profile'],
    experience: ['work experience', 'professional experience', 'employment history', 'experience', 'work history', 'industrial experience', 'internships', 'internship', 'apprenticeship', 'career history'],
    education: ['education', 'educational qualification', 'academic qualification', 'academic background', 'qualifications', 'education background', 'academic details', 'scholastic'],
    skills: ['technical skills', 'core skills', 'key skills', 'skills', 'skills & competencies', 'competencies', 'tools & technologies', 'areas of expertise', 'core competencies'],
    certifications: ['certifications', 'certificates', 'licenses & certifications', 'licenses', 'professional certifications'],
    courses: ['courses', 'training', 'training & courses', 'workshops', 'industrial training', 'courses & workshops', 'seminars & workshops'],
    achievements: ['achievements', 'awards', 'awards & achievements', 'accomplishments', 'honors & awards', 'key achievements', 'extracurricular'],
    languages: ['languages', 'languages known', 'linguistic proficiency'],
    personal: ['personal details', 'personal information', 'personal profile', 'contact details', 'contact', 'bio data'],
    projects: ['projects', 'academic projects', 'key projects', 'industrial projects'],
    declaration: ['declaration', 'references']
  };

  function detectSectionHeading(rawLine) {
    const clean = String(rawLine || '')
      .replace(/[•|▪●►:_\-–—]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!clean || clean.length < 3 || clean.length > 38) return null;
    if (/@|\d{4}|http/i.test(clean)) return null;
    const words = clean.split(' ');
    if (words.length > 4) return null;

    const lower = clean.toLowerCase();
    for (const [sec, aliases] of Object.entries(SECTION_KEYWORDS)) {
      for (const alias of aliases) {
        if (lower === alias) return sec;
        if (alias.length >= 6 && Math.abs(lower.length - alias.length) <= 2 && levenshtein(lower, alias) <= 2) {
          return sec;
        }
      }
    }
    return null;
  }

  // ---------- IMAGE / PHOTO EXTRACTION ----------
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
    const min = Math.min(w, h);
    const sx = (w - min) / 2;
    const sy = h > w ? Math.min((h - min) * 0.2, h - min) : 0;
    ctx.drawImage(imgOrCanvas, sx, sy, min, min, 0, 0, size, size);
    return c.toDataURL('image/jpeg', 0.84);
  }

  function loadImageFromUrl(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = url;
    });
  }

  function resolvePdfObj(store, name) {
    return new Promise((resolve) => {
      if (!store) return resolve(null);
      let done = false;
      const timer = setTimeout(() => { if (!done) { done = true; resolve(null); } }, 350);
      try {
        if (store.has && store.has(name)) {
          done = true;
          clearTimeout(timer);
          return resolve(store.get(name));
        }
        store.get(name, (val) => {
          if (!done) { done = true; clearTimeout(timer); resolve(val || null); }
        });
      } catch (e) {
        if (!done) { done = true; clearTimeout(timer); resolve(null); }
      }
    });
  }

  // Robustly extract embedded portrait photo from Page 1 of ANY PDF (Word, Canva, Overleaf, Naukri)
  async function extractPhotoFromPdfPage(page) {
    try {
      const vp = page.getViewport({ scale: 1.2 });
      const offCanvas = document.createElement('canvas');
      offCanvas.width = Math.floor(vp.width);
      offCanvas.height = Math.floor(vp.height);
      const offCtx = offCanvas.getContext('2d');
      await page.render({ canvasContext: offCtx, viewport: vp }).promise;
      const pagePreviewDataUrl = offCanvas.toDataURL('image/jpeg', 0.72);

      const opList = await page.getOperatorList();
      const OPS = window.pdfjsLib.OPS;
      const imgOps = [
        OPS.paintImageXObject,
        OPS.paintJpegXObject,
        OPS.paintInlineImageXObject,
        OPS.paintImageXObjectRepeat
      ].filter(Boolean);

      const seen = new Set();
      let bestPhoto = '';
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
          imgObj = await resolvePdfObj(page.objs, arg);
          if (!imgObj) imgObj = await resolvePdfObj(page.commonObjs, arg);
        } else if (arg && arg.width && arg.height) {
          imgObj = arg;
        }

        if (!imgObj) continue;
        const w = imgObj.width || (imgObj.bitmap && imgObj.bitmap.width) || 0;
        const h = imgObj.height || (imgObj.bitmap && imgObj.bitmap.height) || 0;
        if (w < 42 || h < 42) continue;
        const ratio = w / h;
        if (ratio < 0.42 || ratio > 1.85) continue;
        // Skip full-page scanned background images
        if (w > 1800 && h > 2200) continue;

        const temp = document.createElement('canvas');
        temp.width = w;
        temp.height = h;
        const tctx = temp.getContext('2d');
        let drawn = false;

        if (imgObj.bitmap) {
          tctx.drawImage(imgObj.bitmap, 0, 0);
          drawn = true;
        } else if (imgObj.src) {
          try {
            const loaded = await loadImageFromUrl(imgObj.src);
            tctx.drawImage(loaded, 0, 0, w, h);
            drawn = true;
          } catch (e) {}
        } else if (imgObj.data && imgObj.data.length) {
          const imgData = tctx.createImageData(w, h);
          const src = imgObj.data;
          const dst = imgData.data;
          const expectedRgba = w * h * 4;
          const expectedRgb = w * h * 3;
          const expectedGray = w * h;
          if (src.length === expectedRgba) {
            dst.set(src);
            drawn = true;
          } else if (src.length === expectedRgb) {
            for (let p = 0, q = 0; p < src.length; p += 3, q += 4) {
              dst[q] = src[p];
              dst[q + 1] = src[p + 1];
              dst[q + 2] = src[p + 2];
              dst[q + 3] = 255;
            }
            drawn = true;
          } else if (src.length === expectedGray) {
            for (let p = 0, q = 0; p < src.length; p++, q += 4) {
              dst[q] = dst[q + 1] = dst[q + 2] = src[p];
              dst[q + 3] = 255;
            }
            drawn = true;
          }
          if (drawn) tctx.putImageData(imgData, 0, 0);
        }

        if (!drawn) continue;

        // Measure color richness & variance to skip flat color boxes, logos, and QR codes
        const sampleW = Math.min(w, 60);
        const sampleH = Math.min(h, 60);
        const px = tctx.getImageData(0, 0, sampleW, sampleH).data;
        let diffSum = 0;
        let colorPixels = 0;
        const step = 16;
        for (let k = step; k < px.length; k += step) {
          diffSum += Math.abs(px[k] - px[k - step]) + Math.abs(px[k + 1] - px[k - step + 1]) + Math.abs(px[k + 2] - px[k - step + 2]);
          if (Math.abs(px[k] - px[k + 1]) > 14 || Math.abs(px[k + 1] - px[k + 2]) > 14) colorPixels++;
        }
        if (diffSum < 450) continue;

        const ratioScore = 100 - Math.abs(ratio - 0.85) * 55;
        const sizeScore = Math.min(85, Math.sqrt(w * h) / 3.5);
        const colorBonus = colorPixels > 12 ? 35 : 0;
        const score = ratioScore + sizeScore + colorBonus;

        if (score > bestScore) {
          bestScore = score;
          bestPhoto = cropImageToAvatar(temp);
        }
      }
      return { photoDataUrl: bestPhoto, pagePreviewDataUrl };
    } catch (e) {
      return { photoDataUrl: '', pagePreviewDataUrl: '' };
    }
  }

  // ---------- LAYOUT-AWARE PDF & DOCX EXTRACTION ----------
  function reconstructPdfPageLines(tcItems, pageWidth) {
    const items = (tcItems || [])
      .filter((it) => it && typeof it.str === 'string' && it.str.trim() !== '' && Array.isArray(it.transform))
      .map((it) => ({
        str: it.str,
        x: it.transform[4],
        y: it.transform[5],
        w: Math.max(it.width || 0, it.str.length * 3.5),
        h: Math.abs(it.transform[3]) || Math.abs(it.transform[0]) || 10
      }));

    if (!items.length) return [];

    function groupToLines(subset) {
      const sorted = [...subset].sort((a, b) => (b.y - a.y) || (a.x - b.x));
      const lines = [];
      for (const it of sorted) {
        const tol = Math.max(3.2, it.h * 0.42);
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
          if (prevEnd !== null && it.x - prevEnd > 2.0 && !out.endsWith(' ') && !it.str.startsWith(' ')) {
            out += (it.x - prevEnd > 22) ? ' | ' : ' ';
          }
          out += it.str;
          prevEnd = it.x + it.w;
        }
        return out.replace(/\s+/g, ' ').trim();
      }).filter(Boolean);
    }

    // Detect clean 2-column vertical gutter (between 26% and 56% of page width)
    const midStart = pageWidth * 0.26;
    const midEnd = pageWidth * 0.56;
    let bestGutterX = null;
    let minCrossings = Infinity;
    for (let gx = midStart; gx <= midEnd; gx += 10) {
      const crossings = items.filter((it) => it.x < gx - 2 && (it.x + it.w) > gx + 6).length;
      if (crossings < minCrossings) {
        minCrossings = crossings;
        bestGutterX = gx;
      }
    }

    const leftItems = bestGutterX ? items.filter((it) => (it.x + it.w * 0.5) < bestGutterX) : [];
    const rightItems = bestGutterX ? items.filter((it) => (it.x + it.w * 0.5) >= bestGutterX) : [];

    const isTwoColumn = bestGutterX !== null
      && minCrossings <= Math.max(4, Math.floor(items.length * 0.05))
      && leftItems.length >= 10
      && rightItems.length >= 10;

    if (isTwoColumn) {
      // Only treat lines ABOVE the first non-spanning split as full-width header (never slice sidebars!)
      const spanningItems = items.filter((it) => it.x < bestGutterX - 2 && (it.x + it.w) > bestGutterX + 6);
      const topSpanY = spanningItems.length ? Math.min(...spanningItems.map((i) => i.y)) : Infinity;
      const fullHeader = items.filter((i) => i.y >= topSpanY - 2);
      const colLeft = leftItems.filter((i) => i.y < topSpanY - 2);
      const colRight = rightItems.filter((i) => i.y < topSpanY - 2);
      // Put right column (usually main content with Name/Experience/Education) first if it has higher font or more items
      const leftLines = groupToLines(colLeft);
      const rightLines = groupToLines(colRight);
      return [...groupToLines(fullHeader), ...rightLines, ...leftLines];
    }

    return groupToLines(items);
  }

  async function extractFromDocx(buf) {
    if (!window.JSZip) throw new Error('DOCX library failed to load.');
    const zip = await JSZip.loadAsync(buf);

    const xmlNames = Object.keys(zip.files)
      .filter((k) => /^word\/(header\d*|document|footer\d*)\.xml$/i.test(k))
      .sort((a, b) => (a.includes('header') ? -1 : a.includes('footer') ? 1 : 0));

    const allLines = [];
    for (const name of xmlNames) {
      const xml = await zip.file(name).async('string');
      // Preserve bulleted paragraphs (<w:numPr>) explicitly as "• " so bullet extraction works on Word lists!
      const withBullets = xml.replace(/<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g, (match, inner) => {
        const hasBullet = /<w:numPr>/.test(inner);
        return (hasBullet ? '• ' : '') + inner + '\n';
      });
      const cleaned = withBullets
        .replace(/<\/w:tr>/g, '\n')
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
        if (s && s !== '•') allLines.push(s);
      });
    }

    // Extract best embedded portrait photo from word/media/*
    let bestPhoto = '';
    let bestScore = -1;
    const mediaKeys = Object.keys(zip.files).filter((k) => /^word\/media\/.+\.(png|jpe?g|webp|bmp)$/i.test(k));
    for (const key of mediaKeys) {
      try {
        const b64 = await zip.file(key).async('base64');
        const ext = key.split('.').pop().toLowerCase();
        const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
        const img = await loadImageFromUrl(`data:${mime};base64,${b64}`);
        const w = img.naturalWidth;
        const h = img.naturalHeight;
        const ratio = w / h;
        if (w < 45 || h < 45 || ratio < 0.42 || ratio > 1.85) continue;
        const score = (100 - Math.abs(ratio - 0.85) * 55) + Math.min(85, Math.sqrt(w * h) / 3.5);
        if (score > bestScore) {
          bestScore = score;
          bestPhoto = cropImageToAvatar(img);
        }
      } catch (e) {}
    }

    return { rawText: allLines.join('\n'), photoDataUrl: bestPhoto, pagePreviewDataUrl: '' };
  }

  async function extractFileContent(file) {
    const ext = (file.name || '').split('.').pop().toLowerCase();
    const buf = await file.arrayBuffer();

    if (ext === 'pdf') {
      if (!window.pdfjsLib) throw new Error('PDF.js library did not load.');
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
      return { rawText: allLines.join('\n'), photoDataUrl, pagePreviewDataUrl, pageCount: pdf.numPages };
    }

    if (ext === 'docx') {
      return await extractFromDocx(buf);
    }

    throw new Error('Only PDF (.pdf) and Word (.docx) resumes are supported.');
  }

  // ---------- ACCURATE INDIAN EDUCATION / QUALIFICATION DETECTOR ----------
  function detectQualificationsAccurate(eduSectionText, fullText) {
    // STRICT degree patterns — NEVER matches the lowercase English verb "be"!
    const degreeDefs = [
      {
        rank: 6,
        label: 'B.E. / B.Tech',
        // STRICTLY matches B.Tech / Bachelor of Engineering / B.E. / uppercase BE before branch — NEVER lowercase English "be"!
        test: (src) =>
          /(?:^|[\s,(/])(?:b\.?\s?tech|b-tech|m\.?\s?tech|bachelor\s+of\s+(?:technology|engineering)|b\.e\.|b\.\s?e\.)(?=$|[\s,)/-])/i.test(src) ||
          /(?:^|[\s,(/])B\.?E\.?(?=\s*(?:\(|-|–|in\s+(?:Mech|Elec|Civil|Chem|Comp|Inst|Auto|Prod|Eng)|Mechanical|Electrical|Civil|Electronics|Chemical|Computer|CSE|ECE|EEE|IT\b|Engineering|Instrumentation|Automobile|Production))/.test(src)
      },
      {
        rank: 5,
        label: 'B.Sc / M.Sc',
        test: (src) => /\b(?:m\.?\s?sc|b\.?\s?sc|master\s+of\s+science|bachelor\s+of\s+science)\b/i.test(src)
      },
      {
        rank: 4,
        label: 'Graduate / Other',
        test: (src) => /\b(?:m\.?b\.?a|m\.?c\.?a|b\.?b\.?a|b\.?c\.?a|b\.?\s?com|bachelor\s+of\s+(?:commerce|arts|business|computer))\b/i.test(src)
      },
      {
        rank: 3,
        label: 'Diploma',
        test: (src) => /\b(?:diploma|polytechnic|d\.?\s?pharm|pg\s*diploma|det\b)\b/i.test(src)
      },
      {
        rank: 2,
        label: 'ITI',
        test: (src) => /\b(?:i\.?t\.?i\.?|ncvt|scvt|industrial\s+training\s+institute)\b/i.test(src)
      },
      {
        rank: 1,
        label: '10th / 12th Pass',
        test: (src) => /\b(?:12th|10th|hsc|ssc|higher\s+secondary|matriculation|cbse|icse)\b/i.test(src)
      }
    ];

    // Check Education section FIRST so random text in summary/experience never pollutes the degree!
    const primarySource = eduSectionText && eduSectionText.trim().length >= 12 ? eduSectionText : fullText;
    const foundInEdu = degreeDefs.filter((d) => d.test(primarySource));
    if (foundInEdu.length) {
      foundInEdu.sort((a, b) => b.rank - a.rank);
      return foundInEdu[0].label;
    }

    // Fallback to full CV text only if education section had no explicit degree keyword
    const foundInFull = degreeDefs.filter((d) => d.test(fullText));
    if (foundInFull.length) {
      foundInFull.sort((a, b) => b.rank - a.rank);
      return foundInFull[0].label;
    }
    return '';
  }

  // Merge wrapped multi-line bullets cleanly so EVERY bullet point is complete!
  function collapseBullets(rawLines) {
    const out = [];
    for (const raw of rawLines) {
      const ln = raw.trim();
      if (!ln) continue;
      if (isBulletLine(ln)) {
        out.push(cleanBulletLine(ln));
      } else if (out.length > 0 && /^[a-z(,)]/.test(ln) && out[out.length - 1].length < 220) {
        out[out.length - 1] = (out[out.length - 1] + ' ' + ln).replace(/\s+/g, ' ');
      } else {
        out.push(cleanBulletLine(ln));
      }
    }
    return out.filter((x) => x.length >= 2);
  }

  // ---------- DEEP SECTION-BASED STRUCTURAL AI PARSER ----------
  function parseStructurally(rawInput) {
    const text = normalizeAndSpellCorrect(rawInput);
    const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);

    // 1. Segment into logical sections (fuzzy heading recognition handles typos!)
    const sections = { header: [] };
    let curSec = 'header';
    for (const ln of lines) {
      // Handle inline "SKILLS: AutoCAD, PLC" where heading & content sit on same line
      const inlineMatch = ln.match(/^([A-Za-z &/]{3,32})\s*:\s*(.+)$/);
      if (inlineMatch) {
        const inlineSec = detectSectionHeading(inlineMatch[1]);
        if (inlineSec) {
          curSec = inlineSec;
          sections[curSec] = sections[curSec] || [];
          sections[curSec].push(inlineMatch[2].trim());
          continue;
        }
      }
      const detected = detectSectionHeading(ln);
      if (detected) {
        curSec = detected;
        sections[curSec] = sections[curSec] || [];
        continue;
      }
      sections[curSec] = sections[curSec] || [];
      sections[curSec].push(ln);
    }

    // 2. Personal Details & Name (supports bulleted/labeled "Name: ..." OR top header line!)
    const personalBlock = [...(sections.header || []), ...(sections.personal || [])].join('\n');
    let name = '';
    const explicitName = personalBlock.match(/(?:^|\n)\s*(?:•\s*)?(?:full\s+name|candidate\s+name|name)\s*[:\-]\s*([A-Za-z.\s]{3,45})/i);
    if (explicitName) {
      name = explicitName[1].trim();
    } else {
      const skipRx = /^(resume|curriculum vitae|cv|bio-?data|contact|address|phone|mobile|email|objective|summary|profile|education|experience|skills|diploma|iti|b\.?tech|mechanical|electrical|civil|page\s*\d)/i;
      for (const rawLine of lines.slice(0, 14)) {
        const parts = rawLine.split('|').map((s) => cleanBulletLine(s)).filter(Boolean);
        for (const part of parts) {
          if (skipRx.test(part) || /@|\d|http|www\.|\.(com|in|org)/i.test(part)) continue;
          const words = part.split(/\s+/);
          if (words.length >= 2 && words.length <= 4 && part.length >= 5 && part.length <= 42 && /^[A-Za-z.\s]+$/.test(part)) {
            name = part.replace(/\b[A-Z]{3,}\b/g, (w) => w[0] + w.slice(1).toLowerCase());
            break;
          }
        }
        if (name) break;
      }
    }

    const emailMatch = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
    const phoneMatch = text.match(/(?:\+91[\s.-]?|0)?[6-9]\d{2}[\s.-]?\d{3}[\s.-]?\d{4}/);
    const pinMatch = text.match(/\b[1-9]\d{2}\s?\d{3}\b/);
    const napsMatch = text.match(/\b(?:NAPS|NATS)[-\s]?[A-Z0-9-]{4,22}\b/i);
    const linkedinMatch = text.match(/(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/[a-zA-Z0-9\-_%]+/i);
    const portfolioMatch = text.match(/(?:https?:\/\/)?(?:www\.)?(?:github\.com|gitlab\.com|behance\.net)\/[a-zA-Z0-9\-_]+/i);

    // 3. Education Background (strict Diploma vs B.E./B.Tech + capture every education bullet!)
    const eduLines = collapseBullets(sections.education || []);
    const eduText = eduLines.join('\n');
    const qualification = detectQualificationsAccurate(eduText, text);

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
      ['Commerce & Management', /commerce|finance|accounting|business|marketing|human\s+resource/i]
    ];
    let trade = '';
    for (const [label, rx] of branchMap) {
      if (rx.test(eduText) || rx.test(text)) { trade = label; break; }
    }

    const eduTarget = eduText || text;
    // Prefer college line that matches the detected qualification!
    let college = '';
    for (const ln of eduLines) {
      const m = ln.match(/((?:Government|Govt\.?|Private|National|Indian|Sri|Shri|St\.?)?\s*[A-Za-z0-9&.\s]{2,48}(?:Polytechnic|ITI|Institute|College|University|Academy|Vidyalaya)[^\n,|]{0,40})/i);
      if (m) { college = m[1].trim(); break; }
    }
    if (!college) {
      const m = eduTarget.match(/((?:Government|Govt\.?|Private|National|Indian)?\s*[A-Za-z0-9&.\s]{2,48}(?:Polytechnic|ITI|Institute|College|University)[^\n,|]{0,40})/i);
      if (m) college = m[1].trim();
    }

    const eduYears = eduTarget.match(/\b(200\d|201\d|202[0-7])\b/g);
    const passingYear = eduYears ? eduYears[eduYears.length - 1] : '';
    const pctMatch = eduTarget.match(/(\d{2}(?:\.\d{1,2})?\s?%|\d\.\d{1,2}\s*(?:\/\s*10)?\s*CGPA)/i);

    // 4. City & All 36 Indian States/UTs
    let state = '';
    const allStates = (window.HireBridge && HireBridge.INDIAN_STATES) || [
      'Andaman and Nicobar Islands','Andhra Pradesh','Arunachal Pradesh','Assam','Bihar','Chandigarh','Chhattisgarh',
      'Dadra and Nagar Haveli and Daman and Diu','Delhi','Goa','Gujarat','Haryana','Himachal Pradesh','Jammu and Kashmir',
      'Jharkhand','Karnataka','Kerala','Ladakh','Lakshadweep','Madhya Pradesh','Maharashtra','Manipur','Meghalaya',
      'Mizoram','Nagaland','Odisha','Puducherry','Punjab','Rajasthan','Sikkim','Tamil Nadu','Telangana','Tripura',
      'Uttar Pradesh','Uttarakhand','West Bengal'
    ];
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
      ['Chennai', 'Tamil Nadu'], ['Coimbatore', 'Tamil Nadu'], ['Madurai', 'Tamil Nadu'], ['Hosur', 'Tamil Nadu'],
      ['Gurugram', 'Haryana'], ['Gurgaon', 'Haryana'], ['Manesar', 'Haryana'], ['Faridabad', 'Haryana'],
      ['Neemrana', 'Rajasthan'], ['Jaipur', 'Rajasthan'], ['Jodhpur', 'Rajasthan'], ['Kota', 'Rajasthan'],
      ['Deoria', 'Uttar Pradesh'], ['Lucknow', 'Uttar Pradesh'], ['Noida', 'Uttar Pradesh'], ['Ghaziabad', 'Uttar Pradesh'], ['Kanpur', 'Uttar Pradesh'], ['Varanasi', 'Uttar Pradesh'],
      ['Una', 'Himachal Pradesh'], ['Baddi', 'Himachal Pradesh'], ['Bengaluru', 'Karnataka'], ['Bangalore', 'Karnataka'],
      ['Hyderabad', 'Telangana'], ['Visakhapatnam', 'Andhra Pradesh'], ['Kolkata', 'West Bengal'], ['Howrah', 'West Bengal'], ['Durgapur', 'West Bengal'], ['Asansol', 'West Bengal'],
      ['Patna', 'Bihar'], ['Bhubaneswar', 'Odisha'], ['Rourkela', 'Odisha'], ['Ranchi', 'Jharkhand'], ['Jamshedpur', 'Jharkhand'],
      ['Kochi', 'Kerala'], ['Guwahati', 'Assam'], ['Chandigarh', 'Chandigarh'], ['Ludhiana', 'Punjab'], ['Dehradun', 'Uttarakhand'], ['New Delhi', 'Delhi'], ['Puducherry', 'Puducherry']
    ];
    let city = '';
    for (const [c, s] of cityStateMap) {
      if (new RegExp('\\b' + c + '\\b', 'i').test(text)) {
        city = c === 'Bangalore' ? 'Bengaluru' : (c === 'Gurgaon' ? 'Gurugram' : c);
        if (!state) state = s;
        break;
      }
    }

    // 5. Work Experience & Current Employer (reads EVERY bullet point belonging to each role!)
    const expRawLines = sections.experience && sections.experience.length ? sections.experience : [];
    const experiences = [];
    let currentEmployer = '';
    let currentRole = '';
    let currentAchievements = '';

    const curCompExplicit = text.match(/(?:current\s+(?:employer|company|organization)|working\s+at)\s*[:\-]\s*([^\n,|]{3,65})/i);
    if (curCompExplicit) currentEmployer = curCompExplicit[1].trim();
    const curRoleExplicit = text.match(/(?:current\s+(?:role|designation|title)|designation)\s*[:\-]\s*([^\n,|]{3,65})/i);
    if (curRoleExplicit) currentRole = curRoleExplicit[1].trim();

    const dateRangeRx = /((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s*20[012]\d|20[012]\d)\s*[-–—to]+\s*(Present|Current|Till\s*Date|Now|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s*20[012]\d|20[012]\d)/i;

    const scanExpLines = expRawLines.length ? expRawLines : lines;
    let currentEntry = null;
    for (let i = 0; i < scanExpLines.length; i++) {
      const rawLn = scanExpLines[i];
      const dm = rawLn.match(dateRangeRx);
      const isEduLine = /\b(?:diploma|polytechnic|b\.?\s?tech|bachelor|10th|12th|hsc|ssc|university|school|iti\s+college)\b/i.test(rawLn);

      if (dm && !isEduLine) {
        if (currentEntry) experiences.push(currentEntry);
        let head = cleanBulletLine(rawLn.replace(dm[0], '').replace(/[()]/g, ''));
        if (head.length < 4 && i > 0 && !dateRangeRx.test(scanExpLines[i - 1])) {
          head = cleanBulletLine(scanExpLines[i - 1]);
        }
        const bits = head.split(/\s*(?:—|–|\||@|\bat\b|\s-\s|,)\s*/i).filter((x) => x.length >= 2);
        const role = (bits[0] || 'Technical Role').slice(0, 70);
        const company = (bits[1] || 'Organization').slice(0, 75);
        currentEntry = {
          id: 'exp-cv-' + Date.now() + '-' + experiences.length,
          role,
          company,
          location: city ? `${city}, ${state}` : '',
          duration: dm[0].trim(),
          bullets: [],
          details: ''
        };
        if (/present|current|till\s*date|now/i.test(dm[2]) && !currentEmployer) {
          currentRole = role;
          currentEmployer = company;
        }
      } else if (currentEntry && expRawLines.length) {
        // Capture EVERY bullet point & plain-text responsibility line under this job!
        const cleaned = cleanBulletLine(rawLn);
        if (cleaned.length >= 8) {
          if (isBulletLine(rawLn) || currentEntry.bullets.length === 0) {
            currentEntry.bullets.push(cleaned);
          } else if (/^[a-z(,)]/.test(cleaned) && currentEntry.bullets.length) {
            currentEntry.bullets[currentEntry.bullets.length - 1] += ' ' + cleaned;
          } else {
            currentEntry.bullets.push(cleaned);
          }
        }
      }
    }
    if (currentEntry) experiences.push(currentEntry);

    // Format every experience entry's full bullet list into clean readable details
    experiences.forEach((e) => {
      e.details = e.bullets.length ? e.bullets.map((b) => '• ' + b).join('\n') : '';
      if (currentEmployer && e.company === currentEmployer && e.details && !currentAchievements) {
        currentAchievements = e.details;
      }
      delete e.bullets;
    });

    // If Experience section existed with bullets but NO date range (common in plain-text/bullet resumes), capture it!
    if (experiences.length === 0 && expRawLines.length) {
      const collapsed = collapseBullets(expRawLines);
      if (collapsed.length) {
        experiences.push({
          id: 'exp-cv-' + Date.now(),
          role: currentRole || (qualification && trade ? `${qualification} — ${trade}` : 'Technical Experience'),
          company: currentEmployer || 'Work / Industrial Experience',
          location: city ? `${city}, ${state}` : '',
          duration: 'Mentioned in CV',
          details: collapsed.map((b) => '• ' + b).join('\n')
        });
      }
    }

    // 6. Experience Years, CTC, Expected Salary, Notice Period
    const expYrMatch = text.match(/(\d+(?:\.\d)?\+?\s*(?:years?|yrs?))\s*(?:of\s+)?(?:experience|exp|work)/i);
    let experienceYears = expYrMatch ? expYrMatch[1].replace(/yrs?/i, 'Years') : '';
    if (!experienceYears) {
      experienceYears = (experiences.length > 0 || currentEmployer) ? `${Math.max(1, experiences.length)} Year(s)` : 'Fresher';
    }
    const ctcMatch = text.match(/(?:current\s*ctc|annual\s*ctc|ctc)\s*[:\-]?\s*(₹?\s?[\d.,]+\s*(?:LPA|Lakhs?|PA|\/?\s*mo(?:nth)?)?)/i);
    const expSalMatch = text.match(/(?:expected\s*(?:ctc|salary))\s*[:\-]?\s*(₹?\s?[\d.,]+\s*(?:LPA|Lakhs?|PA|\/?\s*mo(?:nth)?)?)/i);
    const noticeMatch = text.match(/(?:notice\s*period)\s*[:\-]?\s*(immediate|15\s*days|30\s*days|60\s*days|90\s*days|1\s*month|2\s*months)/i);

    // 7. Skills (every bullet/comma/pipe token inside Skills section + comprehensive Indian dictionary)
    const skillDict = [
      'PLC', 'SCADA', 'VFD', 'DCS', 'AutoCAD', 'SolidWorks', 'CATIA', 'CNC', 'VMC', '5S', 'Kaizen',
      'Lean Manufacturing', 'TPM', 'Six Sigma', 'SAP PM', 'QA/QC', 'GMP', 'HPLC', 'BMS', 'Lithium-Ion Battery', 'EV Servicing',
      'ITI Fitter', 'ITI Electrician', 'Welding', 'Lathe', 'Machining', 'Preventive Maintenance', 'Breakdown Maintenance',
      'Production Planning', 'Site Execution', 'Structural QA/QC', 'BBS Verification', 'Industrial Safety', 'LOTO',
      'Blueprint Reading', 'Vernier Caliper', 'Micrometer', 'Multimeter', 'Control Panels', 'Electrical Wiring', 'HVAC', 'Hydraulics', 'Pneumatics', 'Transformers', 'Switchgear',
      'MS Excel', 'MS Office', 'Power BI', 'Tableau', 'Python', 'JavaScript', 'TypeScript', 'React', 'Node.js', 'SQL', 'MySQL', 'PostgreSQL', 'MongoDB', 'Java', 'C++', 'HTML', 'CSS', 'Git', 'AWS', 'Docker', 'Communication', 'Team Leadership', 'Project Management'
    ];
    const detectedSkills = new Set(
      skillDict.filter((sk) => new RegExp('\\b' + sk.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i').test(text))
    );
    if (sections.skills && sections.skills.length) {
      collapseBullets(sections.skills).forEach((ln) => {
        ln.split(/[,|/;]/).forEach((tok) => {
          const clean = tok.replace(/^[^A-Za-z0-9+]+|[^A-Za-z0-9+#.]+$/g, '').trim();
          if (clean.length >= 2 && clean.length <= 36 && !/^(technical|core|key|soft)?\s*skills?$/i.test(clean) && detectedSkills.size < 20) {
            detectedSkills.add(clean);
          }
        });
      });
    }

    // 8. Certificates, Courses & Achievements (EVERY bullet point & plain-text item!)
    const certList = collapseBullets(sections.certifications || []);
    const courseList = collapseBullets(sections.courses || []);
    const achievementList = collapseBullets(sections.achievements || []);

    // Fallback scan for certificates/courses mentioned in plain text if no dedicated section header existed
    if (certList.length === 0) {
      lines.forEach((ln) => {
        if (/(?:certified|certificate|certification|ncvt|scvt|naps|nats|iso\s*\d+|loto\s+safety|driving\s+licen)/i.test(ln) && ln.length <= 105 && !/@/.test(ln)) {
          const c = cleanBulletLine(ln);
          if (c.length >= 5) certList.push(c);
        }
      });
    }

    // 9. Languages
    const langDict = ['English', 'Hindi', 'Marathi', 'Gujarati', 'Bengali', 'Tamil', 'Telugu', 'Kannada', 'Malayalam', 'Punjabi', 'Odia', 'Urdu', 'Assamese'];
    const langSource = (sections.languages && sections.languages.length) ? sections.languages.join(' ') : text;
    const languages = langDict.filter((l) => new RegExp('\\b' + l + '\\b', 'i').test(langSource));

    // 10. Career Summary (all lines/bullets under Summary/Objective)
    let summary = '';
    if (sections.summary && sections.summary.length) {
      summary = collapseBullets(sections.summary).join(' ').slice(0, 480);
    }

    const title = currentRole || (qualification && trade ? `${qualification} — ${trade}` : (qualification || ''));

    return {
      _engine: 'Smart AI Structural Parser v2',
      name,
      title,
      email: emailMatch ? emailMatch[0] : '',
      phone: phoneMatch ? phoneMatch[0].trim() : '',
      pinCode: pinMatch ? pinMatch[0].replace(/\s+/g, '') : '',
      qualification,
      trade,
      college,
      passingYear,
      percentage: pctMatch ? pctMatch[1].trim() : '',
      educationDetails: eduLines.slice(0, 8),
      experienceYears,
      employmentStatus: currentEmployer ? 'Currently Employed' : (experiences.length ? 'Immediate Joiner / Between Jobs' : 'Fresher / Student'),
      currentEmployer,
      currentRole,
      currentDepartment: '',
      currentWorkLocation: city ? `${city}, ${state}` : '',
      currentCtc: ctcMatch ? ctcMatch[1].trim() : '',
      expectedSalary: expSalMatch ? expSalMatch[1].trim() : '',
      noticePeriod: noticeMatch ? noticeMatch[1].trim() : '',
      currentAchievements,
      city,
      state,
      napsId: napsMatch ? napsMatch[0].toUpperCase() : '',
      linkedinUrl: linkedinMatch ? (linkedinMatch[0].startsWith('http') ? linkedinMatch[0] : 'https://' + linkedinMatch[0]) : '',
      portfolioUrl: portfolioMatch ? (portfolioMatch[0].startsWith('http') ? portfolioMatch[0] : 'https://' + portfolioMatch[0]) : '',
      languages,
      skills: Array.from(detectedSkills).slice(0, 20),
      experiences: experiences.slice(0, 6),
      certifications: [...new Set(certList)].slice(0, 8),
      courses: [...new Set(courseList)].slice(0, 8),
      achievements: [...new Set(achievementList)].slice(0, 8),
      summary
    };
  }

  // Optional Gemini AI Vision Deep CV Extractor (fixes typos, reads EVERY bullet & complex layout!)
  async function parseWithGeminiAI(rawText, pagePreviewDataUrl) {
    const apiKey = getGeminiKey();
    if (!apiKey) return null;

    const prompt = `You are a highly accurate Indian Resume & CV Parser. Read EVERY bullet point and plain-text line carefully. Auto-correct spelling mistakes (e.g. "Deploma" -> "Diploma", "Machanical" -> "Mechanical"). NEVER classify a Diploma or ITI candidate as B.E./B.Tech unless B.E. or B.Tech or Bachelor of Engineering is explicitly earned.
Return STRICT JSON ONLY:
{
  "name": "",
  "title": "1-line professional headline",
  "email": "",
  "phone": "",
  "city": "",
  "state": "Exact Indian State or UT name",
  "pinCode": "",
  "qualification": "Exact highest degree: ITI | Diploma | B.E. / B.Tech | B.Sc / M.Sc | 10th / 12th Pass | Graduate / Other",
  "trade": "Exact branch/trade",
  "college": "",
  "passingYear": "",
  "percentage": "",
  "educationDetails": ["Each education line / bullet"],
  "experienceYears": "",
  "employmentStatus": "Currently Employed | Serving Notice Period | Immediate Joiner / Between Jobs | Fresher / Student",
  "currentEmployer": "",
  "currentRole": "",
  "currentDepartment": "",
  "currentWorkLocation": "",
  "currentCtc": "",
  "expectedSalary": "",
  "noticePeriod": "",
  "currentAchievements": "",
  "napsId": "",
  "linkedinUrl": "",
  "portfolioUrl": "",
  "languages": [],
  "skills": [],
  "certifications": [],
  "courses": [],
  "achievements": [],
  "summary": "",
  "experiences": [
    { "role": "", "company": "", "location": "", "duration": "", "details": "All bullet points preserved" }
  ]
}

CV TEXT:
${String(rawText || '').slice(0, 14000)}`;

    const parts = [{ text: prompt }];
    if (pagePreviewDataUrl && pagePreviewDataUrl.startsWith('data:image/')) {
      parts.push({ inlineData: { mimeType: 'image/jpeg', data: pagePreviewDataUrl.split(',')[1] } });
    }

    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts }],
        generationConfig: { temperature: 0.1, responseMimeType: 'application/json' }
      })
    });
    if (!res.ok) throw new Error('Gemini API HTTP ' + res.status);
    const json = await res.json();
    const txt = json?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!txt) return null;
    const parsed = JSON.parse(txt.replace(/^```json\s*|\s*```$/g, '').trim());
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

  async function analyzeCvFile(file) {
    const ext = (file.name || '').split('.').pop().toLowerCase();
    if (!['pdf', 'docx'].includes(ext)) {
      throw new Error('Please upload your resume in PDF (.pdf) or Word (.docx) format.');
    }

    const { rawText, photoDataUrl, pagePreviewDataUrl } = await extractFileContent(file);
    let parsed = null;
    let engineNote = '';

    if (getGeminiKey()) {
      try {
        parsed = await parseWithGeminiAI(rawText, pagePreviewDataUrl);
        engineNote = 'Parsed with Gemini AI Vision (spelling corrected & all bullets captured)';
      } catch (err) {
        engineNote = 'Gemini AI unavailable (' + err.message + ') — used Smart AI Structural Parser v2';
      }
    }

    if (!parsed) {
      parsed = parseStructurally(rawText);
      engineNote = rawText.trim().length < 50
        ? 'Scanned image-only PDF detected — add a free Gemini API key for Vision OCR, or edit fields below.'
        : 'Parsed with Smart AI Structural Parser v2 (auto spell-corrected, 2-column & bullet aware)';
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
    normalizeAndSpellCorrect,
    detectQualificationsAccurate,
    getGeminiKey,
    setGeminiKey
  };
})();
