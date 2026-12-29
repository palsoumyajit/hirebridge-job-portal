/* HireBridge India — Core Auth, SarkariTantra Live Jobs, Applications & Cloud Sync Engine */
(function () {
  const STORAGE_KEY = 'hirebridge_india_state_v2';
  const SESSION_KEY = 'hirebridge_india_session_v2';
  const CLOUD_URL_KEY = 'hirebridge_india_cloud_url_v2';
  const SUPERUSER_HASH = 'ff7367459d1f3e08b1e2f440711f9eaa26548b85470bf1dd05c7f8a65df67333';

  // Complete list of all 28 Indian States + 8 Union Territories (36 total)
  const INDIAN_STATES = [
    'Andaman and Nicobar Islands',
    'Andhra Pradesh',
    'Arunachal Pradesh',
    'Assam',
    'Bihar',
    'Chandigarh',
    'Chhattisgarh',
    'Dadra and Nagar Haveli and Daman and Diu',
    'Delhi',
    'Goa',
    'Gujarat',
    'Haryana',
    'Himachal Pradesh',
    'Jammu and Kashmir',
    'Jharkhand',
    'Karnataka',
    'Kerala',
    'Ladakh',
    'Lakshadweep',
    'Madhya Pradesh',
    'Maharashtra',
    'Manipur',
    'Meghalaya',
    'Mizoram',
    'Nagaland',
    'Odisha',
    'Puducherry',
    'Punjab',
    'Rajasthan',
    'Sikkim',
    'Tamil Nadu',
    'Telangana',
    'Tripura',
    'Uttar Pradesh',
    'Uttarakhand',
    'West Bengal'
  ];

  function populateStateSelect(selectEl, options) {
    if (!selectEl) return;
    const opts = options || {};
    const current = selectEl.value || opts.selected || '';
    const items = [];
    if (opts.includeAll) items.push(`<option value="">${opts.allLabel || 'All Indian States & UTs'}</option>`);
    if (opts.includePanIndia) items.push('<option value="Pan India">Pan India</option>');
    INDIAN_STATES.forEach((st) => {
      items.push(`<option value="${st}">${st}</option>`);
    });
    selectEl.innerHTML = items.join('');
    if (current) {
      const exact = INDIAN_STATES.find((s) => s.toLowerCase() === current.toLowerCase())
        || (current.toLowerCase().includes('delhi') ? 'Delhi' : '');
      if (exact) selectEl.value = exact;
    }
  }

  // IndexedDB store for large Original CV files (PDF/DOCX) so localStorage NEVER hits 5MB quota
  const IDB_NAME = 'hirebridge_cv_store_v1';
  const IDB_STORE = 'cvs';
  const cvMemoryCache = {};

  function openCvDb() {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') return reject(new Error('No IndexedDB'));
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(IDB_STORE)) {
          req.result.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function saveOriginalCvFile(empId, cvObj) {
    if (!empId || !cvObj) return;
    cvMemoryCache[empId] = cvObj;
    try {
      const db = await openCvDb();
      await new Promise((res, rej) => {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(cvObj, empId);
        tx.oncomplete = res;
        tx.onerror = rej;
      });
    } catch (e) {}
    const dbUrl = getCloudDbUrl();
    if (dbUrl && cvObj.fileDataUrl) {
      try {
        await fetch(`${dbUrl}/hirebridge_india_v2/cv_files/${encodeURIComponent(empId)}.json`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(cvObj)
        });
      } catch (e) {}
    }
  }

  async function loadOriginalCvFile(empId) {
    if (!empId) return null;
    if (cvMemoryCache[empId] && cvMemoryCache[empId].fileDataUrl) return cvMemoryCache[empId];
    try {
      const db = await openCvDb();
      const localCv = await new Promise((res) => {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).get(empId);
        req.onsuccess = () => res(req.result || null);
        req.onerror = () => res(null);
      });
      if (localCv && localCv.fileDataUrl) {
        cvMemoryCache[empId] = localCv;
        return localCv;
      }
    } catch (e) {}
    const dbUrl = getCloudDbUrl();
    if (dbUrl) {
      try {
        const r = await fetch(`${dbUrl}/hirebridge_india_v2/cv_files/${encodeURIComponent(empId)}.json?t=${Date.now()}`, { cache: 'no-store' });
        if (r.ok) {
          const remoteCv = await r.json();
          if (remoteCv && remoteCv.fileDataUrl) {
            cvMemoryCache[empId] = remoteCv;
            return remoteCv;
          }
        }
      } catch (e) {}
    }
    return null;
  }

  function dataUrlToBlob(dataUrl) {
    const parts = String(dataUrl || '').split(',');
    if (parts.length < 2) return null;
    const mimeMatch = parts[0].match(/:(.*?);/);
    const mime = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
    const bin = atob(parts[1]);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: mime });
  }

  function ensureScript(src, globalCheck) {
    if (globalCheck()) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[src="${src}"]`);
      if (existing) {
        const wait = setInterval(() => {
          if (globalCheck()) { clearInterval(wait); resolve(); }
        }, 60);
        setTimeout(() => { clearInterval(wait); resolve(); }, 5000);
        return;
      }
      const s = document.createElement('script');
      s.src = src;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error('Failed to load ' + src));
      document.head.appendChild(s);
    });
  }

  async function ensurePdfJs() {
    await ensureScript(
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
      () => Boolean(window.pdfjsLib)
    );
    if (window.pdfjsLib && !pdfjsLib.GlobalWorkerOptions.workerSrc) {
      pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    }
  }

  async function ensureJsPdf() {
    await ensureScript(
      'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
      () => Boolean(window.jspdf && window.jspdf.jsPDF)
    );
  }

  // Convert text/DOCX/profile resume into a real PDF Blob so ANY CV can be viewed in PDF format inline!
  async function generatePdfBlobFromText(title, text) {
    await ensureJsPdf();
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const margin = 46;
    const maxW = pageW - margin * 2;
    let y = 54;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text(String(title || 'Candidate CV / Resume').slice(0, 80), margin, y);
    y += 12;
    doc.setDrawColor(37, 99, 235);
    doc.setLineWidth(1.5);
    doc.line(margin, y, pageW - margin, y);
    y += 22;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10.5);
    const lines = doc.splitTextToSize(String(text || '').replace(/\r/g, ''), maxW);
    for (const line of lines) {
      if (y > pageH - 50) {
        doc.addPage();
        y = 54;
      }
      doc.text(line, margin, y);
      y += 15;
    }
    return doc.output('blob');
  }

  // Render a real PDF Blob inline inside the website on EVERY desktop & mobile browser using PDF.js Canvas
  async function renderPdfBlobInline(containerEl, pdfBlob, fileName, extraDownloadUrl, extraDownloadName) {
    const pdfBlobUrl = URL.createObjectURL(pdfBlob);
    const cleanName = (fileName || 'Candidate_CV.pdf').replace(/\.(docx|txt)$/i, '.pdf');
    let currentScale = 1.25;
    let pdfDoc = null;

    containerEl.innerHTML = `
      <div class="pdf-viewer-shell">
        <div class="pdf-toolbar">
          <div class="flex-gap" style="gap:0.5rem;">
            <strong>&#128196; ${cleanName}</strong>
            <span class="badge badge-blue" id="hbPdfPageCount">Loading PDF...</span>
          </div>
          <div class="flex-gap" style="gap:0.35rem;">
            <button type="button" class="btn btn-outline btn-sm" id="hbPdfZoomOut" style="background:#1e293b;color:#fff;border-color:#475569;padding:0.2rem 0.55rem;">&minus;</button>
            <span id="hbPdfZoomVal" style="min-width:44px;text-align:center;">125%</span>
            <button type="button" class="btn btn-outline btn-sm" id="hbPdfZoomIn" style="background:#1e293b;color:#fff;border-color:#475569;padding:0.2rem 0.55rem;">+</button>
            <a href="${pdfBlobUrl}" download="${cleanName}" class="btn btn-primary btn-sm" style="padding:0.25rem 0.65rem;">&#11015; Download PDF</a>
            ${extraDownloadUrl ? `<a href="${extraDownloadUrl}" download="${extraDownloadName}" class="btn btn-outline btn-sm" style="background:#1e293b;color:#fff;border-color:#475569;padding:0.25rem 0.65rem;">Original File</a>` : ''}
          </div>
        </div>
        <div class="pdf-pages-viewport" id="hbPdfPagesViewport">
          <div style="color:#e2e8f0;padding:2rem;">Rendering PDF pages inside viewer...</div>
        </div>
      </div>
    `;

    const viewportEl = containerEl.querySelector('#hbPdfPagesViewport');
    const countBadge = containerEl.querySelector('#hbPdfPageCount');
    const zoomValEl = containerEl.querySelector('#hbPdfZoomVal');

    async function drawPages() {
      if (!pdfDoc || !viewportEl) return;
      viewportEl.innerHTML = '';
      zoomValEl.textContent = Math.round(currentScale * 100) + '%';
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
        const page = await pdfDoc.getPage(pageNum);
        const vp = page.getViewport({ scale: currentScale });
        const card = document.createElement('div');
        card.className = 'pdf-page-card';
        const canvas = document.createElement('canvas');
        canvas.width = Math.floor(vp.width * dpr);
        canvas.height = Math.floor(vp.height * dpr);
        canvas.style.width = Math.floor(vp.width) + 'px';
        canvas.style.height = Math.floor(vp.height) + 'px';
        const ctx = canvas.getContext('2d');
        ctx.scale(dpr, dpr);
        card.appendChild(canvas);
        viewportEl.appendChild(card);

        const label = document.createElement('div');
        label.className = 'pdf-page-num';
        label.textContent = `Page ${pageNum} of ${pdfDoc.numPages}`;
        viewportEl.appendChild(label);

        await page.render({ canvasContext: ctx, viewport: vp }).promise;
      }
    }

    try {
      await ensurePdfJs();
      const buf = await pdfBlob.arrayBuffer();
      pdfDoc = await pdfjsLib.getDocument({ data: buf }).promise;
      countBadge.textContent = `${pdfDoc.numPages} Page${pdfDoc.numPages === 1 ? '' : 's'} • PDF`;
      await drawPages();

      containerEl.querySelector('#hbPdfZoomIn').addEventListener('click', () => {
        if (currentScale < 2.2) { currentScale = +(currentScale + 0.2).toFixed(2); drawPages(); }
      });
      containerEl.querySelector('#hbPdfZoomOut').addEventListener('click', () => {
        if (currentScale > 0.65) { currentScale = +(currentScale - 0.2).toFixed(2); drawPages(); }
      });
    } catch (err) {
      // Fallback to native iframe if PDF.js CDN is unreachable
      viewportEl.innerHTML = `<iframe class="cv-frame" src="${pdfBlobUrl}" title="PDF Resume"></iframe>`;
      countBadge.textContent = 'PDF Viewer';
    }
  }

  async function renderOriginalCvInto(containerEl, cvFile, fallbackText) {
    if (!containerEl) return;
    if (!cvFile || (!cvFile.fileDataUrl && !fallbackText)) {
      containerEl.innerHTML = `<div class="card text-center text-muted text-sm">No CV file has been uploaded yet.</div>`;
      return;
    }

    const ext = (cvFile.name || '').split('.').pop().toLowerCase();
    const origBlob = cvFile.fileDataUrl ? dataUrlToBlob(cvFile.fileDataUrl) : null;
    const origBlobUrl = origBlob ? URL.createObjectURL(origBlob) : '';

    // 1) Original PDF -> Render directly inline page-by-page via PDF.js Canvas (works on ALL phones & desktop!)
    if (origBlob && (ext === 'pdf' || (cvFile.mimeType || '').includes('pdf'))) {
      await renderPdfBlobInline(containerEl, origBlob, cvFile.name);
      return;
    }

    // 2) Uploaded DOCX -> Render rich formatted Word template cleanly inside A4 PDF-style viewer + Download PDF & Original .DOCX!
    if (origBlob && (ext === 'docx' || (cvFile.mimeType || '').includes('wordprocessingml'))) {
      let pdfBlobUrl = '';
      const textContent = cvFile.extractedText || fallbackText || '';
      if (textContent) {
        try {
          const pdfBlob = await generatePdfBlobFromText(cvFile.name || 'Candidate CV', textContent);
          pdfBlobUrl = URL.createObjectURL(pdfBlob);
        } catch (e) {}
      }
      const cleanPdfName = (cvFile.name || 'Candidate_CV.docx').replace(/\.docx$/i, '.pdf');
      containerEl.innerHTML = `
        <div class="pdf-viewer-shell">
          <div class="pdf-toolbar">
            <div class="flex-gap" style="gap:0.5rem;">
              <strong>&#128196; ${cvFile.name}</strong>
              <span class="badge badge-green">DOCX Template Viewer</span>
            </div>
            <div class="flex-gap" style="gap:0.35rem;">
              ${pdfBlobUrl ? `<a href="${pdfBlobUrl}" download="${cleanPdfName}" class="btn btn-primary btn-sm" style="padding:0.25rem 0.65rem;">&#11015; Download PDF</a>` : ''}
              <a href="${origBlobUrl}" download="${cvFile.name}" class="btn btn-outline btn-sm" style="background:#1e293b;color:#fff;border-color:#475569;padding:0.25rem 0.65rem;">&#11015; Original .DOCX</a>
            </div>
          </div>
          <div class="pdf-pages-viewport">
            <div class="docx-render-box" id="hbDocxFormattedSheet" style="width:100%;max-width:740px;color:#0f172a;background:#fff;box-shadow:0 8px 24px rgba(0,0,0,0.35);">
              Rendering Word (.docx) template...
            </div>
          </div>
        </div>
      `;
      const sheet = containerEl.querySelector('#hbDocxFormattedSheet');
      if (window.mammoth) {
        try {
          const ab = await origBlob.arrayBuffer();
          const result = await mammoth.convertToHtml({ arrayBuffer: ab });
          if (result && result.value && result.value.trim()) {
            sheet.innerHTML = result.value;
            return;
          }
        } catch (err) {}
      }
      sheet.innerHTML = `<pre style="white-space:pre-wrap;font-family:inherit;color:#0f172a;">${textContent.replace(/</g, '&lt;')}</pre>`;
      return;
    }

    // 3) Fallback -> render extracted text cleanly in PDF.js Canvas viewer
    const textContent = cvFile.extractedText || fallbackText || '';
    if (textContent) {
      const pdfBlob = await generatePdfBlobFromText(cvFile.name || 'Candidate CV', textContent);
      await renderPdfBlobInline(containerEl, pdfBlob, cvFile.name || 'Candidate_CV.pdf', origBlobUrl, cvFile.name || 'original_cv');
      return;
    }
    containerEl.innerHTML = `<div class="card text-center text-muted text-sm">Unable to render CV preview.</div>`;
  }

  // Pure-JS SHA-256 so credential hashing works identically on https:// and file://
  function sha256(ascii) {
    function rightRotate(value, amount) {
      return (value >>> amount) | (value << (32 - amount));
    }
    const mathPow = Math.pow;
    const maxWord = mathPow(2, 32);
    const lengthProperty = 'length';
    let result = '';
    const words = [];
    const asciiBitLength = ascii[lengthProperty] * 8;
    let hash = (sha256.h = sha256.h || []);
    const k = (sha256.k = sha256.k || []);
    let primeCounter = k[lengthProperty];
    const isComposite = {};
    for (let candidate = 2; primeCounter < 64; candidate++) {
      if (!isComposite[candidate]) {
        for (let i = 0; i < 313; i += candidate) isComposite[i] = candidate;
        hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
        k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
      }
    }
    ascii += '\x80';
    while ((ascii[lengthProperty] % 64) - 56) ascii += '\x00';
    for (let i = 0; i < ascii[lengthProperty]; i++) {
      const j = ascii.charCodeAt(i);
      if (j >> 8) return '';
      words[i >> 2] |= j << (((3 - i) % 4) * 8);
    }
    words[words[lengthProperty]] = (asciiBitLength / maxWord) | 0;
    words[words[lengthProperty]] = asciiBitLength;
    for (let j = 0; j < words[lengthProperty]; ) {
      const w = words.slice(j, (j += 16));
      const oldHash = hash;
      hash = hash.slice(0, 8);
      for (let i = 0; i < 64; i++) {
        const w15 = w[i - 15], w2 = w[i - 2];
        const a = hash[0], e = hash[4];
        const temp1 = hash[7] + (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
          ((e & hash[5]) ^ (~e & hash[6])) + k[i] +
          (w[i] = i < 16 ? w[i] : (w[i - 16] + (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
            w[i - 7] + (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) | 0);
        const temp2 = (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
          ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
        hash = [(temp1 + temp2) | 0].concat(hash);
        hash[4] = (hash[4] + temp1) | 0;
      }
      for (let i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
    }
    for (let i = 0; i < 8; i++) {
      for (let j = 3; j + 1; j--) {
        const b = (hash[i] >> (j * 8)) & 255;
        result += (b < 16 ? 0 : '') + b.toString(16);
      }
    }
    return result;
  }

  function hashPassword(emailOrId, password) {
    return sha256(String(emailOrId).trim().toLowerCase() + '::' + String(password));
  }

  function getDeviceLabel() {
    const ua = navigator.userAgent || '';
    if (/Android/i.test(ua)) return 'Android Mobile';
    if (/iPhone|iPad/i.test(ua)) return 'iOS Device';
    if (/Windows/i.test(ua)) return 'Windows Desktop';
    if (/Mac/i.test(ua)) return 'macOS Desktop';
    return 'Web Browser';
  }

  // Fallback seed jobs (mirrors data/live-jobs.json from sarkaritantra.in for offline/file:// use)
  const SEED_JOBS = [
    {
      id: 'st-8593',
      title: 'MRF Walk-in Interview 2027 — Engineer & Supervisor',
      company: 'MRF Ltd.',
      initials: 'MR',
      location: 'Puducherry & Tamil Nadu Plants',
      state: 'Tamil Nadu',
      pinCode: '605106',
      workMode: 'On-site',
      employmentType: 'Full-Time',
      department: 'Plant Maintenance & Production',
      companyType: 'MNC',
      minExp: 0,
      maxExp: 10,
      postedIso: '2026-12-28T15:02:27+05:30',
      views: 412,
      type: 'Walk-in Interview',
      category: 'Diploma & Degree',
      qualification: 'Diploma, BE, B.Tech, B.Sc, M.Sc',
      trade: 'Electrical, Mechanical, Electronics, Mechatronics, Instrumentation',
      salary: 'As per MRF Industry Standards (₹3.6L – ₹8.5L PA)',
      experience: 'Freshers (Supervisor) / 5–10 Years (Engineer)',
      vacancies: 'Multiple Posts',
      ageLimit: 'As per Company Norms',
      interviewDate: '9 January 2027 (9:00 AM – 1:00 PM)',
      joiningTimeline: 'Within 30 Days',
      posted: '28 Dec 2026',
      skills: ['PLC Operation', 'VFD Setup', 'Plant Maintenance', 'Production Planning', 'QA'],
      goodToHaveSkills: ['TPM', 'SAP PM'],
      screeningQuestions: [
        'Are you willing to work in Puducherry or Tamil Nadu manufacturing plants?',
        'Do you have hands-on experience with PLC/VFD or plant maintenance?'
      ],
      facilities: 'Manufacturing Plant Benefits, Shift Allowance, Canteen',
      description: 'MRF Ltd., India\'s No.1 tyre manufacturer, is holding a walk-in interview for Engineer and Supervisor roles in Maintenance, Production & Planning, Quality Assurance, and Plant Technical departments.',
      sourceUrl: 'https://sarkaritantra.in/mrf-walk-in-interview-2027-for-diploma-be-b-tech-b-sc-m-sc/'
    },
    {
      id: 'st-8588',
      title: 'Aarti Industries Walk-in Interview 2027 — Technician & Executive',
      company: 'Aarti Industries Ltd.',
      initials: 'AI',
      location: 'Jhagadia (Zone-4), Bharuch, Gujarat',
      state: 'Gujarat',
      type: 'Walk-in Interview',
      category: 'ITI, Diploma & Degree',
      qualification: 'ITI (IMCP), Diploma, BE, B.Tech, B.Sc',
      trade: 'Instrumentation, Mechanical, Chemical, Process Operations',
      salary: '₹28,000 – ₹65,000 / month',
      experience: '3 to 8 Years',
      vacancies: 'Multiple Posts',
      ageLimit: '21 to 38 Years',
      interviewDate: '1 January 2027 (9:00 AM – 4:00 PM)',
      posted: '28 Dec 2026',
      skills: ['DCS Operation', 'Field Operations', 'Instrumentation & Control', 'Chemical Plant Safety'],
      facilities: 'Transport, Subsidised Canteen, PF & Medical Insurance',
      description: 'Aarti Industries Ltd., a leading speciality chemical company, is hiring Operation Technicians, Operation Executives, Field Operators, DCS Executives, and Officers at Jhagadia Zone-4, Bharuch.',
      sourceUrl: 'https://sarkaritantra.in/aarti-industries-walk-in-interview-2027-for-iti-diploma-be-b-tech-b-sc/'
    },
    {
      id: 'st-8583',
      title: 'Godrej Chemicals Diversity Walk-in Drive 2027 — Associate / JO',
      company: 'Godrej Industries Ltd. (Chemicals)',
      initials: 'GC',
      location: 'Ambernath, Maharashtra',
      state: 'Maharashtra',
      type: 'Walk-in Interview',
      category: 'ITI, Diploma & Degree',
      qualification: 'ITI, Diploma, BE, B.Sc, M.Sc (Women Candidates)',
      trade: 'Chemical, Mechanical, Electrical, Instrumentation, Chemistry QA/QC',
      salary: '₹24,000 – ₹52,000 / month',
      experience: '0 to 5 Years (Freshers Welcome)',
      vacancies: 'Multiple Posts (5 Departments)',
      ageLimit: '18 to 32 Years',
      interviewDate: '7 January 2027 (10:00 AM – 1:00 PM)',
      posted: '28 Dec 2026',
      skills: ['Production', 'QA/QC Chemistry', 'Mechanical Maintenance', 'Electrical', 'Instrumentation'],
      facilities: 'Diversity Drive for Women, Safe Campus, Canteen & Medical',
      description: 'Godrej Industries Ltd. (Chemicals) is hosting a diversity walk-in drive for women candidates for Associate / JO roles across Production, Mechanical, Electrical, QA/QC, and Instrumentation.',
      sourceUrl: 'https://sarkaritantra.in/godrej-chemicals-walk-in-drive-2027-for-iti-diploma-be-b-sc-m-sc/'
    },
    {
      id: 'st-8578',
      title: 'BKT Tyres Campus Placement 2026 — 300 ITI Posts',
      company: 'BKT Tyres (Balkrishna Industries Ltd.)',
      initials: 'BK',
      location: 'Bhuj, Gujarat (Campus Drive: Govt. ITI Deoria, UP)',
      state: 'Gujarat',
      type: 'Campus Placement',
      category: 'ITI Jobs',
      qualification: 'ITI Pass (All Relevant Technical Trades)',
      trade: 'Fitter, Electrician, Machinist, Turner, Welder & ITI Trades',
      salary: '₹25,443 / month (CTC)',
      experience: 'Freshers Can Attend',
      vacancies: '300 Vacancies',
      ageLimit: '18 to 30 Years',
      interviewDate: '31 December 2026 (11:00 AM – 2:00 PM)',
      posted: '28 Dec 2026',
      skills: ['ITI Technical Skills', '8-Hour Shift', 'Tyre Manufacturing', 'Safety Standards'],
      facilities: '8 hrs/day, 26 days/month, Career Growth & Safe Plant Environment',
      description: 'BKT Tyres is holding a mega campus placement drive at Government ITI College, Deoria (UP) via Nobel Career Pvt. Ltd. to hire 300 ITI pass candidates for its Bhuj, Gujarat plant.',
      sourceUrl: 'https://sarkaritantra.in/bkt-campus-placement-2026-for-iti/'
    },
    {
      id: 'st-8573',
      title: 'ANSA Decoglass Apprentice Recruitment 2026 — ITI Fitter',
      company: 'ANSA Decoglass Pvt. Ltd.',
      initials: 'AD',
      location: 'Kosamba, Gujarat',
      state: 'Gujarat',
      type: 'Apprenticeship',
      category: 'ITI Jobs',
      qualification: '10th Pass + ITI in Fitter Trade (2024 / 2025 / 2026 Pass-out)',
      trade: 'ITI Fitter',
      salary: '₹15,500 / month Stipend',
      experience: 'Freshers Can Apply',
      vacancies: '40 Apprentices',
      ageLimit: '18 to 26 Years',
      interviewDate: 'Apply ASAP (Online / CV Screening)',
      posted: '28 Dec 2026',
      skills: ['ITI Fitter', 'Glass Plant Operations', 'NAPS Apprentice'],
      facilities: '12 Casual Leaves/Year, Subsidised Canteen Food, Free Bus Transport',
      description: 'ANSA Decoglass Pvt. Ltd. is recruiting 40 ITI Fitter Apprentices for its glass decoration plant in Kosamba, Gujarat with monthly stipend, subsidised food, and company bus transport.',
      sourceUrl: 'https://sarkaritantra.in/ansa-decoglass-apprentice-recruitment-2026-for-iti/'
    },
    {
      id: 'st-8569',
      title: 'URC Construction Recruitment 2026 — Site & QA/QC Civil Engineers',
      company: 'URC Construction (P) Ltd.',
      initials: 'UC',
      location: 'Palava & Airoli, Navi Mumbai, Maharashtra',
      state: 'Maharashtra',
      type: 'Direct Recruitment',
      category: 'Diploma & Degree',
      qualification: 'Diploma / BE in Civil Engineering',
      trade: 'Civil Engineering (Data Center Projects)',
      salary: '₹35,000 – ₹90,000 / month',
      experience: '3 to 15 Years',
      vacancies: 'Multiple Site Posts',
      ageLimit: '23 to 45 Years',
      interviewDate: 'Last Date: 30 December 2026',
      posted: '28 Dec 2026',
      skills: ['Structural Execution', 'QA/QC Civil', 'Data Center Projects', 'Site Supervision'],
      facilities: 'Free Bachelor Accommodation & Subsidised Food Facility',
      description: 'URC Construction (P) Ltd. is hiring experienced Site Execution Engineers and QA/QC Engineers for Data Center construction projects in Palava and Airoli, Navi Mumbai.',
      sourceUrl: 'https://sarkaritantra.in/urc-construction-recruitment-2026-for-diploma-be/'
    },
    {
      id: 'st-8565',
      title: 'Instor India (EKA Group) Recruitment 2026 — DET & GET Mechanical',
      company: 'Instor India Pvt. Ltd. (EKA Group)',
      initials: 'II',
      location: 'Sector 7, Pithampur, Indore, Madhya Pradesh',
      state: 'Madhya Pradesh',
      type: 'Direct Recruitment',
      category: 'Diploma & Degree',
      qualification: 'Diploma / BE / B.Tech in Mechanical Engineering',
      trade: 'Mechanical Engineering (Electric Bus Plant)',
      salary: '₹18,000 – ₹32,000 / month',
      experience: 'Freshers to 1 Year (Immediate Joiners)',
      vacancies: 'Multiple DET & GET Posts',
      ageLimit: '18 to 28 Years',
      interviewDate: 'Apply ASAP (Immediate Joining)',
      posted: '28 Dec 2026',
      skills: ['Mechanical Production', 'EV Bus Assembly', 'Quality Inspection', 'AutoCAD'],
      facilities: 'EV Manufacturing Exposure, Canteen & Training',
      description: 'Instor India Pvt. Ltd. (EKA Group), electric bus manufacturer, is recruiting Diploma Engineer Trainees (DET) and Graduate Engineer Trainees (GET) at Pithampur near Indore.',
      sourceUrl: 'https://sarkaritantra.in/instor-india-recruitment-2026-for-diploma-be-b-tech/'
    },
    {
      id: 'st-8561',
      title: 'SDTORK Controls Recruitment 2026 — GET, ITI Fitter & Electrician',
      company: 'SDTORK Controls Pvt. Ltd.',
      initials: 'SC',
      location: 'Alandi, Pune, Maharashtra',
      state: 'Maharashtra',
      type: 'Direct Recruitment',
      category: 'ITI & Diploma',
      qualification: 'ITI (Fitter / Electrician) or Diploma (Electrical / Mechanical)',
      trade: 'Fitter, Electrician, Electrical, Mechanical',
      salary: '₹16,500 – ₹28,000 / month',
      experience: 'Freshers (GET) & Experienced ITI Technicians',
      vacancies: '34 to 43+ Posts',
      ageLimit: '18 to 35 Years',
      interviewDate: 'Apply ASAP (Shortlisting Ongoing)',
      posted: '28 Dec 2026',
      skills: ['Electric Actuators', 'Valve Automation', 'ITI Fitter', 'ITI Electrician', 'Assembly'],
      facilities: 'PF, ESIC, Industrial Training & Overtime',
      description: 'SDTORK Controls Pvt. Ltd. in Alandi, Pune is hiring Graduate Engineer Trainees, 15–20 ITI Fitter/Electrician staff, and department executives.',
      sourceUrl: 'https://sarkaritantra.in/sdtork-controls-recruitment-2026-for-iti-diploma/'
    },
    {
      id: 'st-8557',
      title: 'Biozenta Lifescience Walk-In Interview 2026 — ITI Freshers',
      company: 'Biozenta Lifescience Pvt. Ltd.',
      initials: 'BL',
      location: 'Bathri Plant, Haroli, District Una, Himachal Pradesh',
      state: 'Himachal Pradesh',
      type: 'Walk-in Interview',
      category: 'ITI Jobs',
      qualification: 'ITI Pass (Any Trade)',
      trade: 'All ITI Trades Eligible',
      salary: '₹14,000 – ₹19,000 / month',
      experience: 'Freshers Can Apply',
      vacancies: 'Urgent Requirement',
      ageLimit: '18 to 28 Years',
      interviewDate: 'Open Walk-in at Bathri Plant',
      posted: '27 Dec 2026',
      skills: ['Pharma Manufacturing', 'GMP Compliance', 'Machine Operation', 'ITI Technical'],
      facilities: 'Oncology & Critical Care Pharma Plant Training, Shift Allowances',
      description: 'Biozenta Lifescience Pvt. Ltd. is urgently hiring enthusiastic ITI freshers from any trade at its Una, Himachal Pradesh pharmaceutical manufacturing plant.',
      sourceUrl: 'https://sarkaritantra.in/biozenta-lifescience-pvt-ltd-walk-in-interview-2026/'
    },
    {
      id: 'st-8553',
      title: 'Maruti Suzuki Virtual Drive 2026 — 3,000 NAPS & NATS Trainees',
      company: 'Maruti Suzuki India Ltd. (Project)',
      initials: 'MS',
      location: 'Manesar, Gurugram, Haryana',
      state: 'Haryana',
      type: 'Apprenticeship',
      category: 'ITI, Diploma & Degree',
      qualification: 'NAPS: 10th/12th/ITI | NATS: Diploma/Graduate (Male, 18–23 yrs)',
      trade: 'All Technical & General Streams',
      salary: 'NAPS: ₹22,000–₹24,500/mo | NATS: ₹25,000–₹26,500/mo (incl. OT)',
      experience: 'Freshers Eligible',
      vacancies: '3,000 Openings',
      ageLimit: '18 to 23 Years (Male)',
      interviewDate: 'Online Interview: 31 December 2026 (9:30 AM)',
      posted: '27 Dec 2026',
      skills: ['Automotive Assembly', 'NAPS Trainee', 'NATS Trainee', 'Quality Control'],
      facilities: 'Canteen (Lunch, Dinner, 3x Tea & Snacks), Overtime ₹63–₹78/hr',
      description: 'Mega virtual placement drive for Maruti Suzuki Manesar project with 3,000 openings under NAPS (₹18,000 NTH + OT) and NATS (₹19,614 NTH + OT).',
      sourceUrl: 'https://sarkaritantra.in/maruti-suzuki-recruitment-2026/'
    },
    {
      id: 'st-8548',
      title: 'Akasa Clean Energy Recruitment 2026 — EV & Lithium Battery Engineer',
      company: 'Akasa Clean Energy Pvt. Ltd.',
      initials: 'AC',
      location: 'Raipur & Durg, Chhattisgarh',
      state: 'Chhattisgarh',
      type: 'Direct Recruitment',
      category: 'ITI, Diploma & Degree',
      qualification: 'ITI / Diploma / B.Tech (Electrical, Electronics, Mechanical)',
      trade: 'Electrical, Electronics, Mechanical (EV 2W & 3W)',
      salary: '₹18,000 – ₹35,000 / month + Field TA',
      experience: 'Freshers & Experienced Both Eligible',
      vacancies: 'Multiple Field Service Roles',
      ageLimit: '18 to 35 Years (2-Wheeler & Valid DL Mandatory)',
      interviewDate: 'Apply Immediately',
      posted: '26 Dec 2026',
      skills: ['Lithium-Ion Battery', 'BMS Fault Diagnosis', 'EV 2W/3W Servicing', 'Customer Support'],
      facilities: 'Field Travel Allowance, EV Tech Upskilling, Dealer Support Exposure',
      description: 'Akasa Clean Energy Pvt. Ltd. is hiring Service Engineers in Raipur and Durg for lithium-ion battery servicing, BMS fault diagnosis, and EV 2W/3W support.',
      sourceUrl: 'https://sarkaritantra.in/akasa-clean-energy-pvt-ltd-recruitment-2026/'
    },
    {
      id: 'st-8545',
      title: 'Havells India Limited Recruitment 2026 — Production / Assembly Incharge',
      company: 'Havells India Limited',
      initials: 'HI',
      location: 'Consumer Lighting Plant, Neemrana, Rajasthan',
      state: 'Rajasthan',
      type: 'Direct Recruitment',
      category: 'Diploma & Degree',
      qualification: 'Diploma / B.Tech in Electrical or Electronics Engineering',
      trade: 'Electrical & Electronics (Female Candidates Preferred)',
      salary: '₹32,000 – ₹68,000 / month',
      experience: '2 to 7 Years in Assembly / Lighting Production',
      vacancies: 'Engineer / Sr. Engineer / Asst. Manager',
      ageLimit: '22 to 36 Years',
      interviewDate: 'Apply Online / CV Shortlisting',
      posted: '26 Dec 2026',
      skills: ['Lean Manufacturing', '5S', 'Assembly Line Operations', 'Manpower Handling', 'Quality Control'],
      facilities: 'Corporate Benefits, Medical Coverage, Canteen & Career Progression',
      description: 'Havells India Limited is recruiting Production – Assembly/MI Incharge for its Consumer Lighting plant in Neemrana, Rajasthan.',
      sourceUrl: 'https://sarkaritantra.in/havells-india-limited-recruitment-2026/'
    }
  ];

  const DEFAULT_STATE = {
    version: 2,
    lastUpdated: '2026-12-29T03:00:00.000Z',
    liveSyncSource: 'https://sarkaritantra.in/',
    jobs: SEED_JOBS,
    employees: [
      {
        id: 'emp-demo-1',
        name: 'Rohan Deshmukh',
        initials: 'RD',
        email: 'rohan.iti@example.in',
        phone: '+91 98234 51029',
        passwordHash: hashPassword('rohan.iti@example.in', 'Employee@123'),
        qualification: 'Diploma',
        trade: 'Mechanical Engineering',
        college: 'Government Polytechnic, Pune',
        percentage: '78.4%',
        passingYear: '2023',
        experienceYears: '3 Years',
        city: 'Pune',
        state: 'Maharashtra',
        pinCode: '411018',
        location: 'Pune, Maharashtra',
        availability: 'Immediate',
        noticePeriod: 'Immediate',
        employmentStatus: 'Currently Employed',
        currentEmployer: 'Precision Auto Components Pvt. Ltd.',
        currentRole: 'Junior Maintenance Technician',
        currentDepartment: 'Plant Maintenance',
        currentWorkLocation: 'Chakan MIDC, Pune',
        currentStartDate: '2023-07',
        immediatelyAvailable: true,
        currentCtc: '₹3.1 LPA',
        expectedSalary: '₹32,000 / month',
        languages: ['English', 'Hindi', 'Marathi'],
        linkedinUrl: 'https://linkedin.com/in/rohan-deshmukh-mech',
        portfolioUrl: '',
        preferredRoles: 'Maintenance Engineer, Production Supervisor',
        preferredLocations: 'Pune, Mumbai, Bharuch',
        willingToRelocate: true,
        preferredWorkMode: 'On-site',
        preferredEmploymentType: 'Full-Time',
        hideFromEmployer: 'Precision Auto Components',
        profileVisible: true,
        defaultCoverLetter: 'I am a hands-on Diploma Mechanical Engineer ready for immediate plant operations and preventive maintenance roles.',
        photoDataUrl: '',
        napsId: 'NATS-MH-2023-8841',
        title: 'Diploma Mechanical Maintenance & Production Engineer',
        summary: 'Hands-on mechanical technician & diploma engineer experienced in PLC/VFD basics, preventive plant maintenance, 5S standards, and automotive assembly lines.',
        skills: ['Mechanical Maintenance', 'AutoCAD', 'PLC Basics', '5S & Kaizen', 'Quality Control', 'CNC'],
        experiences: [
          {
            id: 'exp-1',
            role: 'Junior Maintenance Technician',
            company: 'Precision Auto Components, Chakan, Pune',
            duration: 'Jul 2023 – Present',
            details: 'Handled preventive maintenance for CNC/VMC production lines, pneumatic presses, and 5S shop-floor compliance.'
          }
        ],
        certifications: ['NATS Apprenticeship Completion Certificate', 'Industrial Safety & LOTO Training'],
        templateStyle: 'tpl-modern',
        resumeFile: null,
        savedJobIds: ['st-8593', 'st-8561'],
        status: 'Active',
        createdAt: '2026-12-20T09:15:00+05:30'
      },
      {
        id: 'emp-demo-2',
        name: 'Ananya Verma',
        initials: 'AV',
        email: 'ananya.elec@example.in',
        phone: '+91 94251 77812',
        passwordHash: hashPassword('ananya.elec@example.in', 'Employee@123'),
        qualification: 'B.E. / B.Tech',
        trade: 'Electrical & Electronics',
        passingYear: '2024',
        experienceYears: '2 Years',
        city: 'Raipur',
        state: 'Chhattisgarh',
        location: 'Raipur, Chhattisgarh',
        availability: '15 Days Notice',
        expectedSalary: '₹42,000 / month',
        napsId: 'NATS-CG-2024-3190',
        title: 'Electrical Production & EV Systems Engineer',
        summary: 'B.Tech Electrical graduate specializing in assembly line supervision, BMS diagnostics, switchgear testing, and lean manufacturing operations.',
        skills: ['Electrical Assembly', 'BMS Fault Diagnosis', 'Lean Manufacturing', '5S', 'Testing'],
        savedJobIds: ['st-8545', 'st-8583'],
        status: 'Active',
        createdAt: '2026-12-22T11:40:00+05:30'
      },
      {
        id: 'emp-demo-3',
        name: 'Vikash Kumar Yadav',
        initials: 'VY',
        email: 'vikash.fitter@example.in',
        phone: '+91 97942 66104',
        passwordHash: hashPassword('vikash.fitter@example.in', 'Employee@123'),
        qualification: 'ITI',
        trade: 'Fitter',
        passingYear: '2025',
        experienceYears: 'Fresher',
        city: 'Deoria',
        state: 'Uttar Pradesh',
        location: 'Deoria, Uttar Pradesh',
        availability: 'Immediate',
        expectedSalary: '₹18,000 / month',
        napsId: 'NAPS-UP-2025-4410',
        title: 'ITI Fitter & Apprentice Candidate',
        summary: 'NCVT certified ITI Fitter (86% marks) looking for industrial apprenticeship, tyre plant, or automotive manufacturing opportunities across Gujarat, Haryana, and Maharashtra.',
        college: 'Government ITI College, Deoria (UP)',
        percentage: '86.0%',
        skills: ['ITI Fitter', 'Industrial Safety', 'Blueprint Reading', 'Machine Operation'],
        experiences: [
          {
            id: 'exp-v1',
            role: 'ITI Trade Workshop Trainee (Fitter)',
            company: 'Govt. ITI Deoria Practical Workshop',
            duration: 'Aug 2023 – Jul 2025',
            details: 'Completed 2-year NCVT Fitter practicals including bench fitting, lathe basics, vernier/micrometer measurements, and industrial safety drills.'
          }
        ],
        certifications: ['NCVT ITI Fitter National Trade Certificate (2025)', 'NAPS Portal Verified Profile'],
        savedJobIds: ['st-8578', 'st-8573', 'st-8553'],
        status: 'Active',
        createdAt: '2026-12-24T14:20:00+05:30'
      },
      {
        id: 'emp-demo-4',
        name: 'Sneha Kulkarni',
        initials: 'SK',
        email: 'sneha.chem@example.in',
        phone: '+91 98672 34018',
        passwordHash: hashPassword('sneha.chem@example.in', 'Employee@123'),
        qualification: 'B.Sc / M.Sc',
        trade: 'Chemistry / QA-QC',
        passingYear: '2022',
        experienceYears: '4 Years',
        city: 'Thane',
        state: 'Maharashtra',
        location: 'Thane, Maharashtra',
        availability: 'Immediate',
        expectedSalary: '₹38,000 / month',
        napsId: '',
        title: 'Chemical Plant QA/QC & Process Chemist',
        summary: 'M.Sc Chemistry specialist with 4 years in speciality chemicals QA/QC testing, titration, HPLC instrumentation, and plant batch documentation.',
        skills: ['QA/QC Chemistry', 'HPLC', 'Chemical Safety', 'DCS Monitoring', 'ISO Compliance'],
        savedJobIds: ['st-8583', 'st-8588'],
        status: 'Active',
        createdAt: '2026-12-25T16:10:00+05:30'
      },
      {
        id: 'emp-demo-5',
        name: 'Sandeep Patel',
        initials: 'SP',
        email: 'sandeep.civil@example.in',
        phone: '+91 98981 20544',
        passwordHash: hashPassword('sandeep.civil@example.in', 'Employee@123'),
        qualification: 'B.E. / B.Tech',
        trade: 'Civil Engineering',
        passingYear: '2020',
        experienceYears: '6 Years',
        city: 'Navi Mumbai',
        state: 'Maharashtra',
        location: 'Navi Mumbai, Maharashtra',
        availability: '1 Month Notice',
        expectedSalary: '₹68,000 / month',
        napsId: '',
        title: 'Senior Civil Site Execution & QA/QC Engineer',
        summary: 'Experienced in large commercial buildings and hyperscale data center concrete execution, BBS verification, structural QA/QC, and contractor supervision.',
        skills: ['Site Execution', 'Structural QA/QC', 'Data Center Infra', 'AutoCAD Civil', 'MS Project'],
        savedJobIds: ['st-8569'],
        status: 'Active',
        createdAt: '2026-12-26T10:05:00+05:30'
      },
      {
        id: 'emp-demo-6',
        name: 'Kiran Nair',
        initials: 'KN',
        email: 'kiran.inst@example.in',
        phone: '+91 94471 88923',
        passwordHash: hashPassword('kiran.inst@example.in', 'Employee@123'),
        qualification: 'Diploma',
        trade: 'Instrumentation & Control',
        passingYear: '2021',
        experienceYears: '5 Years',
        city: 'Bharuch',
        state: 'Gujarat',
        location: 'Bharuch, Gujarat',
        availability: 'Immediate',
        expectedSalary: '₹48,000 / month',
        napsId: '',
        title: 'Instrumentation & DCS Operation Executive',
        summary: '5 years of continuous process chemical plant experience in field transmitters, control valves, Siemens/Honeywell DCS, and hazardous zone calibration.',
        skills: ['DCS Operation', 'PLC & SCADA', 'Control Valves', 'Instrumentation Calibration'],
        savedJobIds: ['st-8588', 'st-8593'],
        status: 'Active',
        createdAt: '2026-12-27T12:30:00+05:30'
      }
    ],
    employers: [
      {
        id: 'org-demo-1',
        companyName: 'Aarti & Industrial Hiring Desk',
        legalName: 'Aarti Industries Limited (Speciality Chemicals)',
        initials: 'AI',
        recruiterName: 'Rajesh Mehta',
        designation: 'Senior Talent Acquisition Manager',
        teamRole: 'HR Manager',
        email: 'hr@aarti-hiring.example.in',
        phone: '+91 98201 44510',
        passwordHash: hashPassword('hr@aarti-hiring.example.in', 'Employer@123'),
        industry: 'Manufacturing, Chemicals & Engineering',
        companyType: 'MNC',
        companySize: '1,000+ Employees',
        foundedYear: '1984',
        city: 'Bharuch',
        state: 'Gujarat',
        hqAddress: 'Zone-4, GIDC Industrial Estate, Jhagadia, Bharuch, Gujarat 393110',
        branchLocations: 'Vapi, Dahej, Tarapur, Navi Mumbai',
        location: 'Bharuch, Gujarat & Pan-India Plants',
        kycDocType: 'GSTIN',
        gstin: '24AAACA4589K1Z5',
        website: 'https://sarkaritantra.in/',
        linkedinUrl: 'https://linkedin.com/company/aarti-industries',
        aboutUs: 'Leading Indian speciality chemicals and industrial manufacturing employer offering safe plant operations, structured technical growth, subsidised canteens, and comprehensive employee benefits.',
        benefits: ['Subsidised Canteen & Bus Transport', 'PF, Gratuity & Family Medical Insurance', 'Shift & Overtime Allowances', 'Technical Upskilling & Safety Training'],
        teamMembers: [
          { name: 'Rajesh Mehta', role: 'HR Manager', email: 'hr@aarti-hiring.example.in' },
          { name: 'Deepak Joshi', role: 'Hiring Lead (Plant Maintenance)', email: 'deepak.plant@aarti-hiring.example.in' }
        ],
        verified: true,
        status: 'Active',
        shortlistedEmployeeIds: ['emp-demo-1', 'emp-demo-6'],
        createdAt: '2026-12-18T10:00:00+05:30'
      },
      {
        id: 'org-demo-2',
        companyName: 'BKT & Automotive Campus Recruiters',
        legalName: 'Balkrishna Industries Limited (BKT Tyres)',
        initials: 'BK',
        recruiterName: 'Priya Nair',
        designation: 'Campus & Apprenticeship Lead',
        teamRole: 'Hiring Lead',
        email: 'campus@bkt-hiring.example.in',
        phone: '+91 98112 77320',
        passwordHash: hashPassword('campus@bkt-hiring.example.in', 'Employer@123'),
        industry: 'Automotive, Tyres & EV Manufacturing',
        companyType: 'MNC',
        companySize: '500–1,000 Employees',
        foundedYear: '1987',
        city: 'Bhuj',
        state: 'Gujarat',
        hqAddress: 'BKT Tyre Manufacturing Campus, Bhuj, Kutch, Gujarat 370105',
        branchLocations: 'Waluj (Aurangabad), Bhiwadi, Chopanki, Deoria Campus Hub',
        location: 'Bhuj, Gujarat & Manesar, Haryana',
        kycDocType: 'GSTIN',
        gstin: '24AABCB2941E1Z2',
        website: 'https://sarkaritantra.in/',
        linkedinUrl: 'https://linkedin.com/company/bkt-tires',
        aboutUs: 'Global off-highway tyre manufacturer conducting pan-India ITI campus placements and NAPS/NATS technical apprenticeships with transparent ₹25,443/month CTC and 8-hour structured shifts.',
        benefits: ['8-Hour Duty (26 Days/Month)', '₹25,443/mo Transparent CTC', 'Safe Plant Campus & Accommodation Support', 'Annual Performance Bonus'],
        teamMembers: [
          { name: 'Priya Nair', role: 'HR Manager', email: 'campus@bkt-hiring.example.in' }
        ],
        verified: true,
        status: 'Active',
        shortlistedEmployeeIds: ['emp-demo-3'],
        createdAt: '2026-12-19T15:30:00+05:30'
      }
    ],
    applications: [
      {
        id: 'app-1001',
        jobId: 'st-8593',
        jobTitle: 'MRF Walk-in Interview 2027 — Engineer & Supervisor',
        company: 'MRF Ltd.',
        location: 'Puducherry & Tamil Nadu Plants',
        employeeId: 'emp-demo-1',
        employeeName: 'Rohan Deshmukh',
        employeeEmail: 'rohan.iti@example.in',
        employeePhone: '+91 98234 51029',
        qualification: 'Diploma',
        trade: 'Mechanical Engineering',
        experience: '3 Years',
        passingYear: '2023',
        coverNote: 'Experienced in plant mechanical maintenance, VFD troubleshooting, and shift production supervision.',
        appliedDate: '2026-12-28',
        updatedAt: '2026-12-28T16:10:00+05:30',
        status: 'Shortlisted',
        employerRemark: 'Profile shortlisted for the 9 Jan 2027 technical maintenance panel. Bring original diploma & experience letters.',
        reviewedBy: 'Rajesh Mehta (Aarti & Industrial Hiring Desk)'
      },
      {
        id: 'app-1002',
        jobId: 'st-8578',
        jobTitle: 'BKT Tyres Campus Placement 2026 — 300 ITI Posts',
        company: 'BKT Tyres (Balkrishna Industries Ltd.)',
        location: 'Bhuj, Gujarat (Campus Drive: Govt. ITI Deoria, UP)',
        employeeId: 'emp-demo-3',
        employeeName: 'Vikash Kumar Yadav',
        employeeEmail: 'vikash.fitter@example.in',
        employeePhone: '+91 97942 66104',
        qualification: 'ITI',
        trade: 'Fitter',
        experience: 'Fresher',
        passingYear: '2025',
        coverNote: 'ITI Fitter pass-out from UP, ready to relocate immediately to Bhuj plant.',
        appliedDate: '2026-12-28',
        updatedAt: '2026-12-28T17:45:00+05:30',
        status: 'Interview Scheduled',
        employerRemark: 'Report at Govt. ITI College Deoria on 31 Dec 2026 at 11:00 AM with Aadhaar, ITI marksheet & 4 photos.',
        reviewedBy: 'Priya Nair (BKT & Automotive Campus Recruiters)'
      },
      {
        id: 'app-1003',
        jobId: 'st-8583',
        jobTitle: 'Godrej Chemicals Diversity Walk-in Drive 2027 — Associate / JO',
        company: 'Godrej Industries Ltd. (Chemicals)',
        location: 'Ambernath, Maharashtra',
        employeeId: 'emp-demo-4',
        employeeName: 'Sneha Kulkarni',
        employeeEmail: 'sneha.chem@example.in',
        employeePhone: '+91 98672 34018',
        qualification: 'B.Sc / M.Sc',
        trade: 'Chemistry / QA-QC',
        experience: '4 Years',
        passingYear: '2022',
        coverNote: 'M.Sc Chemistry candidate with 4 years in QA/QC chemical analysis near Ambernath.',
        appliedDate: '2026-12-28',
        updatedAt: '2026-12-29T08:05:00+05:30',
        status: 'Under Review',
        employerRemark: 'QA/QC department head reviewing lab experience credentials.',
        reviewedBy: 'Rajesh Mehta (Aarti & Industrial Hiring Desk)'
      },
      {
        id: 'app-1004',
        jobId: 'st-8545',
        jobTitle: 'Havells India Limited Recruitment 2026 — Production / Assembly Incharge',
        company: 'Havells India Limited',
        location: 'Consumer Lighting Plant, Neemrana, Rajasthan',
        employeeId: 'emp-demo-2',
        employeeName: 'Ananya Verma',
        employeeEmail: 'ananya.elec@example.in',
        employeePhone: '+91 94251 77812',
        qualification: 'B.E. / B.Tech',
        trade: 'Electrical & Electronics',
        experience: '2 Years',
        passingYear: '2024',
        coverNote: 'B.Tech Electrical graduate with 5S and lighting assembly supervision experience.',
        appliedDate: '2026-12-27',
        updatedAt: '2026-12-28T19:00:00+05:30',
        status: 'Accepted',
        employerRemark: 'Selected for Production Assembly Engineer role! HR offer letter dispatched via email.',
        reviewedBy: 'Rajesh Mehta (Aarti & Industrial Hiring Desk)'
      }
    ],
    activityLog: [
      {
        id: 'act-1',
        time: '2026-12-29T08:30:00+05:30',
        type: 'SYNC',
        actor: 'GitHub Live Sync',
        device: 'Auto Sync Engine',
        message: 'Synced 12 live Indian ITI, Diploma & Degree jobs from sarkaritantra.in'
      },
      {
        id: 'act-2',
        time: '2026-12-29T08:05:00+05:30',
        type: 'REVIEW',
        actor: 'Rajesh Mehta (Employer)',
        device: 'Windows Desktop',
        message: 'Marked Sneha Kulkarni as "Under Review" for Godrej Chemicals Diversity Walk-in Drive'
      },
      {
        id: 'act-3',
        time: '2026-12-28T19:00:00+05:30',
        type: 'REVIEW',
        actor: 'Rajesh Mehta (Employer)',
        device: 'Windows Desktop',
        message: 'Marked Ananya Verma as "Accepted" for Havells India Limited Recruitment 2026'
      },
      {
        id: 'act-4',
        time: '2026-12-28T17:45:00+05:30',
        type: 'APPLY',
        actor: 'Vikash Kumar Yadav (Employee)',
        device: 'Android Mobile',
        message: 'Applied for BKT Tyres Campus Placement 2026 — 300 ITI Posts'
      }
    ],
    notifications: [
      {
        id: 'notif-seed-1',
        recipientRole: 'employee',
        recipientId: 'emp-demo-1',
        title: 'Application Shortlisted — MRF Ltd.',
        body: 'Your application for MRF Walk-in Interview 2027 was marked Shortlisted. Bring original diploma & experience letters.',
        link: 'employee-applications.html?chat=app-1001',
        time: '2026-12-28T16:10:00+05:30',
        read: false
      },
      {
        id: 'notif-seed-2',
        recipientRole: 'employer',
        recipientId: 'all-employers',
        title: 'New Application Received',
        body: 'Sneha Kulkarni (B.Sc / M.Sc — Chemistry) applied for Godrej Chemicals Diversity Walk-in Drive 2027.',
        link: 'employer-dashboard.html?chat=app-1003',
        time: '2026-12-28T18:00:00+05:30',
        read: false
      }
    ],
    conversations: {
      'app-1001': [
        {
          id: 'msg-1',
          senderRole: 'employer',
          senderId: 'org-demo-1',
          senderName: 'Rajesh Mehta (Aarti & Industrial Hiring Desk)',
          text: 'Hello Rohan! Your Diploma Mechanical profile is shortlisted for the MRF Walk-in Interview on 9 Jan 2027. Do you have hands-on experience with PLC & VFD troubleshooting?',
          time: '2026-12-28T16:12:00+05:30'
        },
        {
          id: 'msg-2',
          senderRole: 'employee',
          senderId: 'emp-demo-1',
          senderName: 'Rohan Deshmukh',
          text: 'Thank you sir! Yes, I have 2+ years hands-on experience in preventive maintenance and basic PLC/VFD fault checks. I will attend with all original documents.',
          time: '2026-12-28T16:25:00+05:30'
        }
      ]
    },
    jobAlerts: [
      {
        id: 'alert-seed-1',
        employeeId: 'emp-demo-1',
        label: 'Diploma Mechanical • Maharashtra / Gujarat',
        keyword: 'Mechanical',
        category: 'Diploma & Degree',
        workMode: '',
        type: '',
        channel: 'In-App + Email/WhatsApp Alert',
        active: true,
        createdAt: '2026-12-28T10:00:00+05:30'
      }
    ],
    companyReviews: [
      {
        id: 'rev-1',
        companyKey: 'MRF Ltd.',
        authorName: 'Karthik Subramanian',
        authorRole: 'Maintenance Engineer (3 yrs)',
        rating: 5,
        pros: 'Strong job stability, structured plant safety training, good shift allowances and annual increments.',
        cons: 'Strict rotational shift discipline during peak production.',
        date: '2026-12-18'
      },
      {
        id: 'rev-2',
        companyKey: 'Aarti Industries Ltd.',
        authorName: 'Prakash Patel',
        authorRole: 'DCS Operation Executive',
        rating: 4,
        pros: 'Modern chemical automation systems, bus transport from Bharuch, good medical coverage and learning curve.',
        cons: 'Zone-4 industrial plant requires strict PPE compliance at all times.',
        date: '2026-12-21'
      },
      {
        id: 'rev-3',
        companyKey: 'BKT Tyres (Balkrishna Industries Ltd.)',
        authorName: 'Mahesh Yadav',
        authorRole: 'ITI Technician (Bhuj Plant)',
        rating: 5,
        pros: 'Exact ₹25,443 CTC as promised in campus drive, clean canteen, 8-hour shift and great growth for ITI freshers.',
        cons: 'Bhuj summers are hot, though plant ventilation is well maintained.',
        date: '2026-12-24'
      },
      {
        id: 'rev-4',
        companyKey: 'Maruti Suzuki India Ltd. (Project)',
        authorName: 'Rohit Singh',
        authorRole: 'NATS Diploma Trainee',
        rating: 4,
        pros: 'High monthly earning with overtime, 3x canteen meals & tea, huge brand value on resume.',
        cons: '12-hour shifts with overtime require high stamina.',
        date: '2026-12-26'
      }
    ]
  };

  let stateCache = null;
  const listeners = new Set();
  let channel = null;
  let sseSource = null;
  let liveJobSyncInfo = { mode: 'GitHub Live', lastSynced: DEFAULT_STATE.lastUpdated };

  try {
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel('hirebridge_india_live');
      channel.onmessage = (ev) => {
        if (ev.data && ev.data.type === 'STATE_UPDATED') {
          stateCache = readLocalState();
          notifyListeners();
        }
      };
    }
  } catch (e) {}

  window.addEventListener('storage', (ev) => {
    if (ev.key === STORAGE_KEY) {
      stateCache = readLocalState();
      notifyListeners();
    }
  });

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function isValidFirebaseUrl(url) {
    return /^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:firebaseio\.com|firebasedatabase\.app)\/?$/i.test(String(url || '').trim());
  }

  function getCloudDbUrl() {
    try {
      const params = new URLSearchParams(window.location.search);
      const fromUrl = params.get('cloud');
      if (fromUrl && isValidFirebaseUrl(fromUrl)) {
        const clean = fromUrl.trim().replace(/\/+$/, '');
        localStorage.setItem(CLOUD_URL_KEY, clean);
        return clean;
      }
      const saved = localStorage.getItem(CLOUD_URL_KEY);
      if (saved && isValidFirebaseUrl(saved)) return saved.replace(/\/+$/, '');
    } catch (e) {}
    const cfg = (window.HIREBRIDGE_CLOUD_CONFIG && window.HIREBRIDGE_CLOUD_CONFIG.firebaseDbUrl) || '';
    return isValidFirebaseUrl(cfg) ? cfg.trim().replace(/\/+$/, '') : '';
  }

  function setCloudDbUrl(url) {
    const clean = String(url || '').trim().replace(/\/+$/, '');
    try {
      if (clean) localStorage.setItem(CLOUD_URL_KEY, clean);
      else localStorage.removeItem(CLOUD_URL_KEY);
    } catch (e) {}
    disconnectCloudStream();
    if (clean) {
      connectCloudStream();
      pushStateToCloud(getState());
    }
    notifyListeners();
    updateLiveBadgeUI();
  }

  function readLocalState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.version === 2) return parsed;
      }
    } catch (e) {}
    return clone(DEFAULT_STATE);
  }

  function getState() {
    if (!stateCache) stateCache = readLocalState();
    return stateCache;
  }

  function saveState(nextState, skipCloudPush) {
    if (!skipCloudPush) {
      nextState.lastUpdated = new Date().toISOString();
    }
    stateCache = nextState;
    try {
      // Keep localStorage lightweight by stripping heavy binary fileDataUrl (stored in IndexedDB & Firebase cv_files)
      const lightCopy = clone(nextState);
      if (lightCopy.cv_files) delete lightCopy.cv_files;
      (lightCopy.employees || []).forEach((e) => {
        if (e.resumeFile && e.resumeFile.fileDataUrl) delete e.resumeFile.fileDataUrl;
      });
      localStorage.setItem(STORAGE_KEY, JSON.stringify(lightCopy));
    } catch (e) {}
    if (channel) {
      try { channel.postMessage({ type: 'STATE_UPDATED', ts: nextState.lastUpdated }); } catch (e) {}
    }
    if (!skipCloudPush) {
      pushStateToCloud(nextState);
    }
    notifyListeners();
  }

  async function pushStateToCloud(st) {
    const dbUrl = getCloudDbUrl();
    if (!dbUrl) return;
    try {
      // Use PATCH on root keys so separate cv_files node is preserved untouched!
      const payload = clone(st);
      delete payload.cv_files;
      (payload.employees || []).forEach((e) => {
        if (e.resumeFile && e.resumeFile.fileDataUrl) delete e.resumeFile.fileDataUrl;
      });
      await fetch(dbUrl + '/hirebridge_india_v2.json', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
    } catch (e) {
      // Offline or rules restriction; local state stays intact
    }
  }

  let cloudPollTimer = null;

  function disconnectCloudStream() {
    if (sseSource) {
      try { sseSource.close(); } catch (e) {}
      sseSource = null;
    }
    if (cloudPollTimer) {
      clearInterval(cloudPollTimer);
      cloudPollTimer = null;
    }
  }

  function pullStateFromCloud(dbUrl, isInitial) {
    return fetch(dbUrl + '/hirebridge_india_v2.json?t=' + Date.now(), { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((remote) => {
        if (remote && remote.version === 2) {
          if (!Array.isArray(remote.notifications)) remote.notifications = clone(DEFAULT_STATE.notifications);
          if (!remote.conversations || typeof remote.conversations !== 'object') remote.conversations = clone(DEFAULT_STATE.conversations);
          if (!Array.isArray(remote.jobAlerts)) remote.jobAlerts = clone(DEFAULT_STATE.jobAlerts);
          if (!Array.isArray(remote.companyReviews)) remote.companyReviews = clone(DEFAULT_STATE.companyReviews);
          const local = getState();
          const remoteTs = Date.parse(remote.lastUpdated || 0) || 0;
          const localTs = Date.parse(local.lastUpdated || 0) || 0;
          if (isInitial || remoteTs > localTs) {
            saveState(remote, true);
          }
        } else if (isInitial) {
          pushStateToCloud(getState());
        }
      })
      .catch(() => {});
  }

  function connectCloudStream() {
    const dbUrl = getCloudDbUrl();
    if (!dbUrl) return;
    liveJobSyncInfo.mode = 'Live Cloud Sync';
    updateLiveBadgeUI();

    pullStateFromCloud(dbUrl, true);

    // Real-time Server-Sent Events stream across all devices
    if (typeof EventSource !== 'undefined') {
      try {
        sseSource = new EventSource(dbUrl + '/hirebridge_india_v2.json');
        sseSource.addEventListener('put', (e) => {
          try {
            const payload = JSON.parse(e.data);
            if (payload && payload.path === '/' && payload.data && payload.data.version === 2) {
              saveState(payload.data, true);
            }
          } catch (err) {}
        });
      } catch (e) {}
    }

    // Fallback live sync every 10s for mobile browsers that pause SSE in background
    cloudPollTimer = setInterval(() => pullStateFromCloud(dbUrl, false), 10000);
  }

  // Pull fresh live-jobs.json published by GitHub Pages / GitHub Actions
  async function syncGitHubLiveJobs(forceNotify) {
    try {
      const res = await fetch('data/live-jobs.json?t=' + Date.now(), { cache: 'no-store' });
      if (!res.ok) return false;
      const data = await res.json();
      if (!data || !Array.isArray(data.jobs)) return false;

      const st = getState();
      const customJobs = (st.jobs || []).filter((j) => !String(j.id).startsWith('st-'));
      const merged = [...customJobs, ...data.jobs];
      st.jobs = merged;
      st.liveSyncSource = data.source || 'https://sarkaritantra.in/';
      liveJobSyncInfo.lastSynced = data.lastSynced || new Date().toISOString();
      if (!getCloudDbUrl()) liveJobSyncInfo.mode = 'Live • GitHub';
      saveState(st, true);
      updateLiveBadgeUI();
      if (forceNotify) showToast(`Synced ${data.jobs.length} live Indian jobs from SarkariTantra feed!`);
      return true;
    } catch (e) {
      return false;
    }
  }

  function notifyListeners() {
    renderNotifDropdownContent();
    listeners.forEach((fn) => {
      try { fn(getState()); } catch (e) {}
    });
  }

  function logActivity(type, actor, message) {
    const st = getState();
    st.activityLog = st.activityLog || [];
    st.activityLog.unshift({
      id: 'act-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
      time: new Date().toISOString(),
      type,
      actor,
      device: getDeviceLabel(),
      message
    });
    if (st.activityLog.length > 100) st.activityLog = st.activityLog.slice(0, 100);
    saveState(st);
  }

  // Session Management (separate roles: employee, employer, superuser)
  function getSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function setSession(session) {
    try {
      if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
      else localStorage.removeItem(SESSION_KEY);
    } catch (e) {}
    notifyListeners();
  }

  function logout() {
    const sess = getSession();
    if (sess) {
      logActivity('LOGOUT', `${sess.name} (${sess.role})`, `Signed out from ${sess.role} portal`);
    }
    setSession(null);
  }

  function getCurrentEmployee() {
    const sess = getSession();
    if (!sess || sess.role !== 'employee') return null;
    return getState().employees.find((e) => e.id === sess.userId) || null;
  }

  function getCurrentEmployer() {
    const sess = getSession();
    if (!sess || sess.role !== 'employer') return null;
    return getState().employers.find((e) => e.id === sess.userId) || null;
  }

  function isSuperuser() {
    const sess = getSession();
    return Boolean(sess && sess.role === 'superuser' && sess.verifiedHash === SUPERUSER_HASH);
  }

  function registerEmployee(data) {
    const st = getState();
    const email = data.email.trim().toLowerCase();
    const phone = data.phone.trim();
    if (st.employees.some((e) => e.email.toLowerCase() === email)) {
      return { ok: false, error: 'An employee account with this email already exists.' };
    }
    if (st.employers.some((e) => e.email.toLowerCase() === email)) {
      return { ok: false, error: 'This email is registered as an Employer account. Use a separate email for Employee signup.' };
    }
    const initials = data.name.trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase() || 'EM';
    const newEmp = {
      id: 'emp-' + Date.now(),
      name: data.name.trim(),
      initials,
      email,
      phone,
      passwordHash: hashPassword(email, data.password),
      qualification: data.qualification,
      trade: data.trade.trim(),
      passingYear: data.passingYear || '2026',
      experienceYears: data.experienceYears || 'Fresher',
      city: data.city.trim(),
      state: data.state,
      location: `${data.city.trim()}, ${data.state}`,
      availability: data.availability || 'Immediate',
      expectedSalary: data.expectedSalary || '₹20,000 / month',
      napsId: (data.napsId || '').trim(),
      title: data.title || `${data.qualification} — ${data.trade}`,
      summary: data.summary || `${data.qualification} (${data.trade}) candidate from ${data.city}, ${data.state} seeking technical/industrial roles.`,
      skills: (data.skills || []).length ? data.skills : [data.qualification, data.trade],
      savedJobIds: [],
      status: 'Active',
      createdAt: new Date().toISOString()
    };
    st.employees.unshift(newEmp);
    saveState(st);
    setSession({ role: 'employee', userId: newEmp.id, name: newEmp.name, email: newEmp.email, loginAt: new Date().toISOString() });
    logActivity('SIGNUP', `${newEmp.name} (Employee)`, `Registered new Employee account (${newEmp.qualification} - ${newEmp.trade}, ${newEmp.state})`);
    return { ok: true, user: newEmp };
  }

  function normalizePhone10(val) {
    const digits = String(val || '').replace(/\D/g, '');
    return digits.length >= 10 ? digits.slice(-10) : '';
  }

  function matchesIdentifier(account, rawIdentifier) {
    const clean = String(rawIdentifier || '').trim().toLowerCase();
    if (!clean) return false;
    if (account.email && account.email.toLowerCase() === clean) return true;
    const input10 = normalizePhone10(clean);
    const acc10 = normalizePhone10(account.phone);
    return Boolean(input10 && acc10 && input10 === acc10);
  }

  function loginEmployee(identifier, password) {
    const st = getState();
    const emp = st.employees.find((e) => matchesIdentifier(e, identifier));
    if (!emp) {
      if (st.employers.some((o) => matchesIdentifier(o, identifier))) {
        return { ok: false, error: 'This is an Employer account. Please sign in on the Employer Login page.' };
      }
      return { ok: false, error: 'No Employee account found with that email or mobile number.' };
    }
    if (emp.status === 'Suspended') {
      return { ok: false, error: 'This Employee account has been suspended by the administrator.' };
    }
    if (emp.passwordHash !== hashPassword(emp.email, password)) {
      return { ok: false, error: 'Incorrect password. Please try again.' };
    }
    setSession({ role: 'employee', userId: emp.id, name: emp.name, email: emp.email, loginAt: new Date().toISOString() });
    logActivity('LOGIN', `${emp.name} (Employee)`, `Logged into Employee Portal`);
    return { ok: true, user: emp };
  }

  function registerEmployer(data) {
    const st = getState();
    const email = data.email.trim().toLowerCase();
    if (st.employers.some((e) => e.email.toLowerCase() === email)) {
      return { ok: false, error: 'An Employer account with this official email already exists.' };
    }
    if (st.employees.some((e) => e.email.toLowerCase() === email)) {
      return { ok: false, error: 'This email is registered as an Employee account. Employers must use a separate work email.' };
    }
    const initials = data.companyName.trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase() || 'CO';
    const newOrg = {
      id: 'org-' + Date.now(),
      companyName: data.companyName.trim(),
      legalName: (data.legalName || data.companyName).trim(),
      initials,
      recruiterName: data.recruiterName.trim(),
      designation: data.designation.trim() || 'HR Manager',
      teamRole: data.teamRole || 'HR Manager',
      email,
      phone: data.phone.trim(),
      passwordHash: hashPassword(email, data.password),
      industry: data.industry,
      companyType: data.companyType || 'Manufacturing',
      companySize: data.companySize || '100–500 Employees',
      foundedYear: (data.foundedYear || '2018').trim(),
      city: data.city.trim(),
      state: data.state,
      hqAddress: (data.hqAddress || `${data.city.trim()}, ${data.state}`).trim(),
      branchLocations: (data.branchLocations || '').trim(),
      location: `${data.city.trim()}, ${data.state}`,
      kycDocType: data.kycDocType || 'GSTIN',
      gstin: (data.gstin || '').trim().toUpperCase(),
      website: (data.website || '').trim(),
      linkedinUrl: (data.linkedinUrl || '').trim(),
      aboutUs: (data.aboutUs || `${data.companyName.trim()} is hiring technical and engineering talent across India.`).trim(),
      benefits: ['PF & Medical Coverage', 'Safe Workplace', 'Career Progression'],
      teamMembers: [{ name: data.recruiterName.trim(), role: data.teamRole || 'HR Manager', email }],
      verified: Boolean((data.gstin || '').trim().length >= 8),
      status: 'Active',
      shortlistedEmployeeIds: [],
      createdAt: new Date().toISOString()
    };
    st.employers.unshift(newOrg);
    saveState(st);
    setSession({ role: 'employer', userId: newOrg.id, name: newOrg.companyName, recruiter: newOrg.recruiterName, email: newOrg.email, loginAt: new Date().toISOString() });
    logActivity('SIGNUP', `${newOrg.companyName} (Employer)`, `Registered new Employer account (HR: ${newOrg.recruiterName}, ${newOrg.location})`);
    return { ok: true, user: newOrg };
  }

  function loginEmployer(identifier, password) {
    const st = getState();
    const org = st.employers.find((o) => matchesIdentifier(o, identifier));
    if (!org) {
      if (st.employees.some((e) => matchesIdentifier(e, identifier))) {
        return { ok: false, error: 'This is an Employee account. Please use the Employee Login page.' };
      }
      return { ok: false, error: 'No Employer account found for that work email or mobile number.' };
    }
    if (org.status === 'Suspended') {
      return { ok: false, error: 'This Employer account has been suspended by the administrator.' };
    }
    if (org.passwordHash !== hashPassword(org.email, password)) {
      return { ok: false, error: 'Incorrect Employer password.' };
    }
    setSession({ role: 'employer', userId: org.id, name: org.companyName, recruiter: org.recruiterName, email: org.email, loginAt: new Date().toISOString() });
    logActivity('LOGIN', `${org.companyName} (Employer)`, `Logged into Employer Dashboard (Recruiter: ${org.recruiterName})`);
    return { ok: true, user: org };
  }

  function loginSuperuser(suId, passcode) {
    const computed = sha256(String(suId).trim() + '::' + String(passcode));
    if (computed !== SUPERUSER_HASH) {
      return { ok: false, error: 'Invalid Superuser ID or Passcode.' };
    }
    setSession({
      role: 'superuser',
      userId: 'root-admin',
      name: 'Superuser Root',
      email: suId.trim(),
      verifiedHash: SUPERUSER_HASH,
      loginAt: new Date().toISOString()
    });
    logActivity('ADMIN', 'Superuser Root', 'Authenticated into Hidden Live Operations Console');
    return { ok: true };
  }

  function showToast(message) {
    let toast = document.getElementById('hb-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'hb-toast';
      toast.className = 'toast';
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => toast.classList.remove('show'), 3200);
  }

  function statusBadgeClass(status) {
    const map = {
      'Accepted': 'badge-green',
      'Offer': 'badge-green',
      'Shortlisted': 'badge-blue',
      'Interview Scheduled': 'badge-purple',
      'Viewed by Recruiter': 'badge-blue',
      'Under Review': 'badge-amber',
      'Reviewing': 'badge-amber',
      'On Hold': 'badge-saffron',
      'Rejected': 'badge-red',
      'Applied': 'badge-gray'
    };
    return map[status] || 'badge-gray';
  }

  // Automated AI Match Relevance Scoring (0–100%)
  function computeMatchScore(job, candidateOrApp) {
    if (!job || !candidateOrApp) return 72;
    let score = 45;
    const jobText = [job.title, job.qualification, job.trade, job.category, job.location, job.state, ...(job.skills || [])]
      .filter(Boolean).join(' ').toLowerCase();

    const qual = String(candidateOrApp.qualification || '').toLowerCase();
    if (qual && jobText.includes(qual.split('/')[0].trim())) score += 16;

    const tradeWords = String(candidateOrApp.trade || '').toLowerCase().split(/[\s/,&-]+/).filter((w) => w.length > 2);
    if (tradeWords.some((w) => jobText.includes(w))) score += 15;

    const candSkills = (candidateOrApp.skills || []).map((s) => s.toLowerCase());
    if (candSkills.length) {
      const matched = candSkills.filter((s) => jobText.includes(s)).length;
      score += Math.min(16, matched * 5);
    } else if (candidateOrApp.coverNote) {
      const note = candidateOrApp.coverNote.toLowerCase();
      const matched = (job.skills || []).filter((s) => note.includes(s.toLowerCase())).length;
      score += Math.min(14, matched * 5 + 6);
    }

    const answers = candidateOrApp.screeningAnswers || [];
    if (answers.length) {
      const yesCount = answers.filter((a) => /^yes/i.test(String(a.answer || '').trim())).length;
      score += Math.round((yesCount / answers.length) * 8);
    } else {
      score += 5;
    }

    return Math.max(52, Math.min(99, score));
  }

  // Generate downloadable .ics Calendar Invite for scheduled interviews
  function downloadInterviewICS(app, schedule) {
    const dt = (schedule && schedule.date ? schedule.date.replace(/-/g, '') : '20270109');
    const tm = (schedule && schedule.time ? schedule.time.replace(/:/g, '') + '00' : '100000');
    const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//HireBridge India//Interview Scheduler//EN',
      'BEGIN:VEVENT',
      `UID:${app.id}@hirebridge.in`,
      `DTSTAMP:${dt}T${tm}`,
      `DTSTART:${dt}T${tm}`,
      `SUMMARY:Interview: ${app.jobTitle} — ${app.company}`,
      `DESCRIPTION:Candidate: ${app.employeeName} | Mode: ${(schedule && schedule.mode) || 'In-Person'} | Notes: ${(schedule && schedule.notes) || app.employerRemark || ''}`,
      `LOCATION:${(schedule && schedule.venue) || app.location}`,
      'END:VEVENT',
      'END:VCALENDAR'
    ].join('\r\n');
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `HireBridge-Interview-${app.id}.ics`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function pushNotification(recipientRole, recipientId, title, body, link) {
    const st = getState();
    st.notifications = st.notifications || [];
    st.notifications.unshift({
      id: 'notif-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
      recipientRole,
      recipientId,
      title,
      body,
      link: link || '',
      time: new Date().toISOString(),
      read: false
    });
    if (st.notifications.length > 150) st.notifications = st.notifications.slice(0, 150);
    saveState(st);
  }

  function getMyNotifications() {
    const sess = getSession();
    if (!sess) return [];
    const list = getState().notifications || [];
    if (sess.role === 'employee') {
      return list.filter((n) => n.recipientRole === 'employee' && (n.recipientId === sess.userId || n.recipientId === 'all-employees'));
    }
    if (sess.role === 'employer') {
      return list.filter((n) => n.recipientRole === 'employer' && (n.recipientId === sess.userId || n.recipientId === 'all-employers'));
    }
    if (sess.role === 'superuser') {
      return list.slice(0, 30);
    }
    return [];
  }

  function markNotificationsRead(notifId) {
    const sess = getSession();
    if (!sess) return;
    const st = getState();
    st.notifications = st.notifications || [];
    st.notifications.forEach((n) => {
      if (notifId) {
        if (n.id === notifId) n.read = true;
      } else {
        if (sess.role === 'employee' && n.recipientRole === 'employee' && (n.recipientId === sess.userId || n.recipientId === 'all-employees')) n.read = true;
        if (sess.role === 'employer' && n.recipientRole === 'employer' && (n.recipientId === sess.userId || n.recipientId === 'all-employers')) n.read = true;
      }
    });
    saveState(st);
  }

  function formatRelativeTime(iso) {
    try {
      const diffSec = Math.floor((Date.now() - Date.parse(iso)) / 1000);
      if (diffSec < 60) return 'Just now';
      if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
      if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
      return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
    } catch (e) {
      return '';
    }
  }

  function renderNotifDropdownContent() {
    const badge = document.getElementById('hbNotifCount');
    const listEl = document.getElementById('hbNotifList');
    if (!listEl) return;
    const myNotifs = getMyNotifications();
    const unreadCount = myNotifs.filter((n) => !n.read).length;
    if (badge) {
      badge.textContent = unreadCount > 9 ? '9+' : String(unreadCount);
      badge.style.display = unreadCount > 0 ? 'inline-flex' : 'none';
    }
    if (myNotifs.length === 0) {
      listEl.innerHTML = `<div style="padding:1.25rem;text-align:center;" class="text-sm text-muted">No notifications yet. Live job status &amp; message alerts appear here.</div>`;
      return;
    }
    listEl.innerHTML = myNotifs.slice(0, 20).map((n) => `
      <a href="${n.link || '#'}" class="notif-item ${n.read ? '' : 'unread'}" data-nid="${n.id}">
        <div class="notif-item-title">
          <span>${n.title}</span>
          ${n.read ? '' : '<span style="width:8px;height:8px;border-radius:50%;background:var(--primary);flex-shrink:0;margin-top:4px;"></span>'}
        </div>
        <div class="notif-item-body">${n.body}</div>
        <div class="notif-item-time">${formatRelativeTime(n.time)}</div>
      </a>
    `).join('');

    listEl.querySelectorAll('.notif-item').forEach((item) => {
      item.addEventListener('click', () => {
        markNotificationsRead(item.dataset.nid);
      });
    });
  }

  function updateLiveBadgeUI() {
    const el = document.getElementById('hbLiveBadgeText');
    if (el) {
      el.textContent = getCloudDbUrl() ? 'LIVE CLOUD' : 'LIVE';
    }
    renderNotifDropdownContent();
  }

  function renderHeaderFooter(activePage) {
    const isEmployeePage = ['employee-profile', 'employee-applications', 'employee-resume-builder', 'employee-auth'].includes(activePage);
    const isEmployerPage = ['employer-dashboard', 'employer-post-job', 'employee-directory', 'employer-auth'].includes(activePage);
    const sess = getSession();
    const role = sess ? sess.role : 'guest';

    let authButtonsHtml = `
      <a href="employee-auth.html" class="btn btn-outline btn-sm">Employee Login</a>
      <a href="employer-auth.html" class="btn btn-primary btn-sm">Employer Login</a>
    `;

    const notifBellHtml = (role === 'employee' || role === 'employer') ? `
      <div class="notif-wrap" id="hbNotifWrap">
        <button type="button" class="notif-btn" id="hbNotifBtn" aria-label="Notifications" title="Live Job Status &amp; Message Notifications">
          &#128276;
          <span class="notif-count" id="hbNotifCount" style="display:none;">0</span>
        </button>
        <div class="notif-panel" id="hbNotifPanel">
          <div class="notif-head">
            <strong class="text-sm">Live Notifications</strong>
            <button type="button" id="hbMarkAllReadBtn" class="btn btn-outline btn-sm" style="padding:0.2rem 0.55rem;font-size:0.75rem;">Mark all read</button>
          </div>
          <div class="notif-list" id="hbNotifList"></div>
        </div>
      </div>
    ` : '';

    if (role === 'employee') {
      const curEmp = getCurrentEmployee();
      const avatarChip = (curEmp && curEmp.photoDataUrl)
        ? `<img src="${curEmp.photoDataUrl}" class="avatar-xs" alt="" />`
        : '&#128100;';
      authButtonsHtml = `
        ${notifBellHtml}
        <a href="employee-profile.html" class="user-pill" title="Employee Account">${avatarChip} ${sess.name}</a>
        <button type="button" id="hbLogoutBtn" class="btn btn-outline btn-sm">Logout</button>
      `;
    } else if (role === 'employer') {
      const curOrg = getCurrentEmployer();
      const logoChip = (curOrg && curOrg.logoDataUrl)
        ? `<img src="${curOrg.logoDataUrl}" class="avatar-xs" alt="" />`
        : '&#127970;';
      authButtonsHtml = `
        ${notifBellHtml}
        <a href="employer-dashboard.html" class="user-pill" style="background:var(--accent-light);color:#047857;" title="Employer Account">${logoChip} ${sess.name}</a>
        <button type="button" id="hbLogoutBtn" class="btn btn-outline btn-sm">Logout</button>
      `;
    } else if (role === 'superuser') {
      authButtonsHtml = `
        <span class="user-pill" style="background:#1e293b;color:#fff;">&#128737; Root Session</span>
        <button type="button" id="hbLogoutBtn" class="btn btn-outline btn-sm">Logout</button>
      `;
    }

    const employeeNavHtml = role === 'employer' ? '' : `
      <div class="nav-item">
        <button type="button" class="dropdown-toggle ${isEmployeePage ? 'active' : ''}">
          Employees &#9662;
        </button>
        <div class="dropdown-menu">
          ${role !== 'employee' ? `
          <a href="employee-auth.html" class="${activePage === 'employee-auth' ? 'active' : ''}">
            <strong>Employee Login / Sign Up</strong>
            <span class="sub">Job seeker credentials</span>
          </a>
          <a href="employee-auth.html?tab=forgot">
            <strong>Forgot Employee Password</strong>
            <span class="sub">Reset via Email or Phone OTP</span>
          </a>` : ''}
          <a href="employee-profile.html" class="${activePage === 'employee-profile' ? 'active' : ''}">
            <strong>My Employee Profile</strong>
            <span class="sub">CV upload, experience &amp; edit profile</span>
          </a>
          <a href="employee-resume-builder.html" class="${activePage === 'employee-resume-builder' ? 'active' : ''}">
            <strong>AI CV / Resume Builder</strong>
            <span class="sub">AI suggestions &amp; 5 custom templates</span>
          </a>
          <a href="employee-applications.html" class="${activePage === 'employee-applications' ? 'active' : ''}">
            <strong>My Applications</strong>
            <span class="sub">My applied jobs &amp; live status</span>
          </a>
        </div>
      </div>
    `;

    const employerNavHtml = role === 'employee' ? '' : `
      <div class="nav-item">
        <button type="button" class="dropdown-toggle ${isEmployerPage ? 'active' : ''}">
          Employers &#9662;
        </button>
        <div class="dropdown-menu">
          ${role !== 'employer' ? `
          <a href="employer-auth.html" class="${activePage === 'employer-auth' ? 'active' : ''}">
            <strong>Employer Login / Sign Up</strong>
            <span class="sub">Company &amp; HR credentials</span>
          </a>
          <a href="employer-auth.html?tab=forgot">
            <strong>Forgot Employer Password</strong>
            <span class="sub">Reset via Work Email or Phone OTP</span>
          </a>` : ''}
          <a href="employer-dashboard.html" class="${activePage === 'employer-dashboard' ? 'active' : ''}">
            <strong>Employer Dashboard</strong>
            <span class="sub">Review, accept &amp; reject applicants</span>
          </a>
          <a href="employer-post-job.html" class="${activePage === 'employer-post-job' ? 'active' : ''}">
            <strong>Post a Job / Walk-in</strong>
            <span class="sub">Publish campus or direct drive</span>
          </a>
          <a href="employee-directory.html" class="${activePage === 'employee-directory' ? 'active' : ''}">
            <strong>Talent Directory</strong>
            <span class="sub">Explore &amp; shortlist candidates</span>
          </a>
        </div>
      </div>
    `;

    const headerHtml = `
      <header class="site-header">
        <div class="container nav-inner">
          <div class="flex-gap" style="gap:0.65rem;">
            <a href="index.html" class="brand">
              <span class="brand-mark">HB</span>
              <span>HireBridge <small style="font-size:0.72rem;font-weight:700;color:var(--primary);">INDIA</small></span>
            </a>
            <span class="live-pill" title="Live job updates enabled">
              <span class="live-dot"></span>
              <span id="hbLiveBadgeText">${getCloudDbUrl() ? 'LIVE CLOUD' : 'LIVE'}</span>
            </span>
          </div>

          <button class="mobile-toggle" id="mobileMenuBtn" aria-label="Toggle Menu">&#9776;</button>

          <nav class="nav-links" id="mainNavLinks">
            <a href="index.html" class="nav-link ${activePage === 'index' ? 'active' : ''}">Jobs</a>
            ${employeeNavHtml}
            ${employerNavHtml}
            <a href="pricing.html" class="nav-link ${activePage === 'pricing' ? 'active' : ''}">Pricing</a>
            <a href="company-profile.html" class="nav-link ${activePage === 'company-profile' ? 'active' : ''}">Companies</a>
            <a href="about.html" class="nav-link ${activePage === 'about' ? 'active' : ''}">About</a>
            <a href="support.html" class="nav-link ${activePage === 'support' ? 'active' : ''}">Support</a>
            <a href="resources.html" class="nav-link ${activePage === 'resources' ? 'active' : ''}">Resources</a>
          </nav>

          <div class="nav-actions">
            ${authButtonsHtml}
          </div>
        </div>
      </header>
    `;

    const footerHtml = `
      <footer class="site-footer">
        <div class="container">
          <div class="footer-grid">
            <div>
              <a href="index.html" class="brand" style="color:#fff;margin-bottom:0.75rem;">
                <span class="brand-mark">HB</span>
                <span>HireBridge India</span>
              </a>
              <p class="text-sm" style="color:#94a3b8;max-width:310px;">
                India's live job portal for ITI, Diploma, B.E./B.Tech, B.Sc/M.Sc walk-in interviews, campus placements, NAPS/NATS apprenticeships, and direct hiring. Powered by live updates from SarkariTantra.in.
              </p>
            </div>

            <div>
              <h4 class="footer-heading">For Employees</h4>
              <ul class="footer-links">
                <li><a href="employee-auth.html">Employee Login &amp; Sign Up</a></li>
                <li><a href="employee-profile.html">My Employee Profile</a></li>
                <li><a href="employee-resume-builder.html">AI CV / Resume Builder</a></li>
                <li><a href="employee-applications.html">My Applications &amp; Status</a></li>
              </ul>
            </div>

            <div>
              <h4 class="footer-heading">For Employers</h4>
              <ul class="footer-links">
                <li><a href="employer-auth.html">Employer Login &amp; Sign Up</a></li>
                <li><a href="employer-dashboard.html">Employer Review Dashboard</a></li>
                <li><a href="employer-post-job.html">Post Job / Walk-In Drive</a></li>
                <li><a href="employee-directory.html">Talent Directory (Employers)</a></li>
              </ul>
            </div>

            <div>
              <h4 class="footer-heading">Platform &amp; Support</h4>
              <ul class="footer-links">
                <li><a href="index.html">Live Indian Job Listings</a></li>
                <li><a href="about.html">About HireBridge India</a></li>
                <li><a href="pricing.html">Pricing &amp; Plans (₹ INR)</a></li>
                <li><a href="support.html">Help &amp; Support Center</a></li>
                <li><a href="resources.html">Walk-in Checklist &amp; Policies</a></li>
              </ul>
            </div>
          </div>

          <div class="footer-bottom">
            <span>&copy; 2026 HireBridge India Job Portal. Live listings sourced with reference to SarkariTantra.in.</span>
            <span>ITI &bull; Diploma &bull; B.E./B.Tech &bull; Apprenticeships</span>
          </div>
        </div>
      </footer>
    `;

    const headerHost = document.getElementById('site-header');
    const footerHost = document.getElementById('site-footer');
    if (headerHost) headerHost.innerHTML = headerHtml;
    if (footerHost) footerHost.innerHTML = footerHtml;

    const mobileBtn = document.getElementById('mobileMenuBtn');
    const navLinks = document.getElementById('mainNavLinks');
    if (mobileBtn && navLinks) {
      mobileBtn.addEventListener('click', () => navLinks.classList.toggle('mobile-open'));
    }

    const logoutBtn = document.getElementById('hbLogoutBtn');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', () => {
        logout();
        showToast('Signed out successfully.');
        setTimeout(() => { window.location.href = 'index.html'; }, 400);
      });
    }

    document.querySelectorAll('.dropdown-toggle').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const parent = btn.closest('.nav-item');
        document.querySelectorAll('.nav-item.open').forEach((item) => {
          if (item !== parent) item.classList.remove('open');
        });
        parent.classList.toggle('open');
      });
    });

    document.addEventListener('click', () => {
      document.querySelectorAll('.nav-item.open').forEach((item) => item.classList.remove('open'));
      const np = document.getElementById('hbNotifPanel');
      if (np) np.classList.remove('open');
    });

    const notifBtn = document.getElementById('hbNotifBtn');
    const notifPanel = document.getElementById('hbNotifPanel');
    if (notifBtn && notifPanel) {
      notifBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        notifPanel.classList.toggle('open');
        renderNotifDropdownContent();
      });
      notifPanel.addEventListener('click', (e) => e.stopPropagation());
    }
    const markAllBtn = document.getElementById('hbMarkAllReadBtn');
    if (markAllBtn) {
      markAllBtn.addEventListener('click', () => {
        markNotificationsRead(null);
        renderNotifDropdownContent();
        showToast('All notifications marked as read.');
      });
    }
    renderNotifDropdownContent();
  }

  // Initialize live sync automatically on page load
  if (getCloudDbUrl()) {
    connectCloudStream();
  }
  syncGitHubLiveJobs(false);
  setInterval(() => syncGitHubLiveJobs(false), 30000);

  window.HireBridge = {
    renderLayout: renderHeaderFooter,
    showToast,
    statusBadgeClass,
    onLiveUpdate: (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    getState,
    saveState,
    getSession,
    logout,
    getCurrentEmployee,
    getCurrentEmployer,
    isSuperuser,
    registerEmployee,
    loginEmployee,
    registerEmployer,
    loginEmployer,
    loginSuperuser,
    getCloudDbUrl,
    setCloudDbUrl,
    syncGitHubLiveJobs,
    getLiveInfo: () => ({ ...liveJobSyncInfo, cloudUrl: getCloudDbUrl() }),
    getActivityLog: () => getState().activityLog || [],
    logActivity,

    // Jobs API (strictly Employer or Superuser for mutations)
    getJobs: () => getState().jobs || [],
    addJob: (job, actorName) => {
      const org = getCurrentEmployer();
      if (!org && !isSuperuser()) {
        return { ok: false, error: 'Only logged-in Employers can post jobs.' };
      }
      const st = getState();
      if (org) job.ownerEmployerId = org.id;
      st.jobs.unshift(job);
      saveState(st);
      // Trigger live Job Alerts for matching Employees
      (st.jobAlerts || []).filter((al) => al.active).forEach((al) => {
        const hay = [job.title, job.company, job.location, job.state, job.qualification, job.trade, job.workMode, job.type, ...(job.skills || [])]
          .filter(Boolean).join(' ').toLowerCase();
        const kwOk = !al.keyword || hay.includes(al.keyword.toLowerCase());
        const catOk = !al.category || job.category === al.category;
        const modeOk = !al.workMode || (job.workMode || 'On-site') === al.workMode;
        if (kwOk && catOk && modeOk) {
          pushNotification(
            'employee',
            al.employeeId,
            `Job Alert Match: ${job.title}`,
            `${job.company} posted a new ${job.workMode || 'On-site'} role in ${job.location} matching your alert "${al.label}".`,
            `index.html`
          );
        }
      });
      logActivity('JOB_POST', actorName || (org ? org.companyName : job.company), `Published new job: ${job.title} (${job.location})`);
      return { ok: true, job };
    },
    incrementJobView: (jobId) => {
      const st = getState();
      const job = (st.jobs || []).find((j) => j.id === jobId);
      if (job) {
        job.views = (job.views || 120) + 1;
        saveState(st);
      }
    },
    deleteJob: (jobId, actorName) => {
      if (!getCurrentEmployer() && !isSuperuser()) {
        return { ok: false, error: 'Only logged-in Employers can close jobs.' };
      }
      const st = getState();
      const target = st.jobs.find((j) => j.id === jobId);
      st.jobs = st.jobs.filter((j) => j.id !== jobId);
      saveState(st);
      if (target) logActivity('JOB_CLOSE', actorName || 'Employer', `Closed job listing: ${target.title}`);
      return { ok: true };
    },

    // Saved jobs (strictly Employee-only; isolated per logged-in employee)
    getSavedJobIds: () => {
      const emp = getCurrentEmployee();
      return emp ? (emp.savedJobIds || []) : [];
    },
    toggleSaveJob: (jobId) => {
      const empSession = getCurrentEmployee();
      if (!empSession) {
        return { ok: false, error: 'Please sign in as an Employee to save jobs.' };
      }
      const st = getState();
      const emp = st.employees.find((e) => e.id === empSession.id);
      if (!emp) return { ok: false, error: 'Employee account not found.' };
      emp.savedJobIds = emp.savedJobIds || [];
      const idx = emp.savedJobIds.indexOf(jobId);
      let isSaved;
      if (idx >= 0) {
        emp.savedJobIds.splice(idx, 1);
        isSaved = false;
      } else {
        emp.savedJobIds.push(jobId);
        isSaved = true;
      }
      saveState(st);
      return { ok: true, saved: isSaved };
    },

    // Applications & Employer Decision API (strict RBAC)
    getApplications: () => {
      if (!getCurrentEmployer() && !isSuperuser()) return [];
      return getState().applications || [];
    },
    getMyApplications: () => {
      const emp = getCurrentEmployee();
      if (!emp) return [];
      const all = getState().applications || [];
      return all.filter((a) => a.employeeId === emp.id || a.employeeEmail.toLowerCase() === emp.email.toLowerCase());
    },
    submitApplication: (job, formDetails) => {
      const emp = getCurrentEmployee();
      if (!emp) {
        return { ok: false, error: 'Only logged-in Employees can apply to jobs. Please sign in with your Employee account.' };
      }
      const st = getState();
      const applicantEmail = emp.email.trim().toLowerCase();
      if (st.applications.some((a) => a.jobId === job.id && (a.employeeId === emp.id || a.employeeEmail.toLowerCase() === applicantEmail))) {
        return { ok: false, error: 'You have already applied to this job opening.' };
      }
      const app = {
        id: 'app-' + Date.now(),
        jobId: job.id,
        jobTitle: job.title,
        company: job.company,
        location: job.location,
        employeeId: emp.id,
        employeeName: (formDetails.name || emp.name).trim(),
        employeeEmail: applicantEmail,
        employeePhone: (formDetails.phone || emp.phone).trim(),
        qualification: formDetails.qualification || emp.qualification || 'ITI / Diploma',
        trade: formDetails.trade || emp.trade || 'Technical',
        experience: formDetails.experience || emp.experienceYears || 'Fresher',
        passingYear: formDetails.passingYear || emp.passingYear || '2026',
        noticePeriod: emp.noticePeriod || emp.availability || 'Immediate',
        expectedSalary: emp.expectedSalary || '',
        resumeName: emp.resumeFile ? emp.resumeFile.name : 'HireBridge Profile Resume',
        screeningAnswers: formDetails.screeningAnswers || [],
        coverNote: formDetails.coverNote || emp.defaultCoverLetter || 'One-Click Applied via HireBridge India profile.',
        appliedDate: new Date().toISOString().slice(0, 10),
        updatedAt: new Date().toISOString(),
        status: 'Applied',
        matchScore: computeMatchScore(job, { ...emp, screeningAnswers: formDetails.screeningAnswers || [], coverNote: formDetails.coverNote }),
        employerRemark: 'Application received. Waiting for employer screening.',
        internalNotes: [],
        interviewSchedule: null,
        reviewedBy: ''
      };
      st.applications.unshift(app);
      saveState(st);
      pushNotification(
        'employer',
        'all-employers',
        `New Applicant: ${app.employeeName}`,
        `${app.employeeName} (${app.qualification} - ${app.trade}) applied for "${job.title}".`,
        `employer-dashboard.html?chat=${encodeURIComponent(app.id)}`
      );
      pushNotification(
        'employee',
        emp.id,
        `Application Submitted — ${job.company}`,
        `Your application for "${job.title}" was received and is awaiting employer screening.`,
        `employee-applications.html`
      );
      logActivity('APPLY', `${app.employeeName} (Employee)`, `Applied for "${job.title}" at ${job.company}`);
      return { ok: true, application: app };
    },
    updateApplicationStatus: (appId, newStatus, remark, reviewerName) => {
      if (!getCurrentEmployer() && !isSuperuser()) {
        return false;
      }
      const st = getState();
      const app = st.applications.find((a) => a.id === appId);
      if (!app) return false;
      app.status = newStatus;
      if (remark !== undefined && remark !== null && remark.trim() !== '') {
        app.employerRemark = remark.trim();
      } else if (!app.employerRemark) {
        app.employerRemark = `Status updated to ${newStatus}.`;
      }
      app.reviewedBy = reviewerName || 'Employer Desk';
      app.updatedAt = new Date().toISOString();
      saveState(st);
      pushNotification(
        'employee',
        app.employeeId,
        `Status Updated: ${newStatus}`,
        `${app.company} updated "${app.jobTitle}" to "${newStatus}". ${app.employerRemark}`,
        `employee-applications.html?chat=${encodeURIComponent(app.id)}`
      );
      logActivity('REVIEW', reviewerName || 'Employer', `Set ${app.employeeName}'s application for "${app.jobTitle}" to "${newStatus}"`);
      return true;
    },
    withdrawApplication: (appId) => {
      const emp = getCurrentEmployee();
      const root = isSuperuser();
      if (!emp && !root) return false;
      const st = getState();
      const target = st.applications.find((a) => a.id === appId);
      if (!target) return false;
      if (!root && target.employeeId !== emp.id && target.employeeEmail.toLowerCase() !== emp.email.toLowerCase()) {
        return false;
      }
      st.applications = st.applications.filter((a) => a.id !== appId);
      saveState(st);
      pushNotification(
        'employer',
        'all-employers',
        `Application Withdrawn`,
        `${target.employeeName} withdrew their application for "${target.jobTitle}".`,
        `employer-dashboard.html`
      );
      logActivity('WITHDRAW', root ? 'Superuser Root' : `${target.employeeName} (Employee)`, `Withdrew application for "${target.jobTitle}"`);
      return true;
    },

    // Job-Specific Employer <-> Applied Employee Conversations (strict RBAC)
    getConversation: (appId) => {
      const st = getState();
      const app = (st.applications || []).find((a) => a.id === appId);
      if (!app) return [];
      const emp = getCurrentEmployee();
      const org = getCurrentEmployer();
      const root = isSuperuser();
      if (!root && !org) {
        if (!emp || (app.employeeId !== emp.id && app.employeeEmail.toLowerCase() !== emp.email.toLowerCase())) {
          return [];
        }
      }
      return (st.conversations && st.conversations[appId]) ? st.conversations[appId] : [];
    },
    sendConversationMessage: (appId, text) => {
      const clean = String(text || '').trim();
      if (!clean) return { ok: false, error: 'Message cannot be empty.' };
      const st = getState();
      const app = (st.applications || []).find((a) => a.id === appId);
      if (!app) return { ok: false, error: 'Application not found.' };

      const emp = getCurrentEmployee();
      const org = getCurrentEmployer();
      const root = isSuperuser();
      let senderRole = '';
      let senderId = '';
      let senderName = '';

      if (org) {
        senderRole = 'employer';
        senderId = org.id;
        senderName = `${org.recruiterName} (${org.companyName})`;
      } else if (emp) {
        if (app.employeeId !== emp.id && app.employeeEmail.toLowerCase() !== emp.email.toLowerCase()) {
          return { ok: false, error: 'You can only message employers on your own job applications.' };
        }
        senderRole = 'employee';
        senderId = emp.id;
        senderName = emp.name;
      } else if (root) {
        senderRole = 'employer';
        senderId = 'root-admin';
        senderName = 'HireBridge Admin Desk';
      } else {
        return { ok: false, error: 'Please sign in to send messages.' };
      }

      st.conversations = st.conversations || {};
      st.conversations[appId] = st.conversations[appId] || [];
      const msg = {
        id: 'msg-' + Date.now() + '-' + Math.floor(Math.random() * 999),
        senderRole,
        senderId,
        senderName,
        text: clean,
        time: new Date().toISOString()
      };
      st.conversations[appId].push(msg);
      saveState(st);

      if (senderRole === 'employer') {
        pushNotification(
          'employee',
          app.employeeId,
          `New Message from ${senderName}`,
          `Re: ${app.jobTitle} — "${clean.slice(0, 90)}"`,
          `employee-applications.html?chat=${encodeURIComponent(appId)}`
        );
      } else {
        pushNotification(
          'employer',
          'all-employers',
          `Reply from ${app.employeeName}`,
          `Re: ${app.jobTitle} — "${clean.slice(0, 90)}"`,
          `employer-dashboard.html?chat=${encodeURIComponent(appId)}`
        );
      }
      logActivity('CHAT', senderName, `Sent message on "${app.jobTitle}" (${app.employeeName})`);
      return { ok: true, message: msg };
    },

    // Private Internal Recruiter Notes & Team Tags (NEVER visible to employees)
    addInternalRecruiterNote: (appId, noteText, taggedMember) => {
      const org = getCurrentEmployer();
      if (!org && !isSuperuser()) return { ok: false, error: 'Employer login required.' };
      const st = getState();
      const app = st.applications.find((a) => a.id === appId);
      if (!app) return { ok: false, error: 'Application not found.' };
      app.internalNotes = app.internalNotes || [];
      app.internalNotes.unshift({
        id: 'inote-' + Date.now(),
        author: org ? `${org.recruiterName} (${org.teamRole || 'HR'})` : 'Superuser Root',
        taggedMember: (taggedMember || '').trim(),
        text: String(noteText || '').trim(),
        time: new Date().toISOString()
      });
      saveState(st);
      return { ok: true };
    },
    // Integrated Interview Scheduler (updates status, sends chat + live notification, supports .ics calendar export)
    scheduleInterview: (appId, schedule) => {
      const org = getCurrentEmployer();
      if (!org && !isSuperuser()) return { ok: false, error: 'Employer login required.' };
      const st = getState();
      const app = st.applications.find((a) => a.id === appId);
      if (!app) return { ok: false, error: 'Application not found.' };
      const reviewer = org ? `${org.recruiterName} (${org.companyName})` : 'Superuser Root';
      app.interviewSchedule = {
        date: schedule.date,
        time: schedule.time,
        mode: schedule.mode || 'In-Person / Walk-in',
        venue: schedule.venue || app.location,
        notes: schedule.notes || ''
      };
      app.status = 'Interview Scheduled';
      app.employerRemark = `Interview scheduled on ${schedule.date} at ${schedule.time} (${app.interviewSchedule.mode}) — ${app.interviewSchedule.venue}. ${app.interviewSchedule.notes}`.trim();
      app.reviewedBy = reviewer;
      app.updatedAt = new Date().toISOString();
      st.conversations = st.conversations || {};
      st.conversations[appId] = st.conversations[appId] || [];
      st.conversations[appId].push({
        id: 'msg-' + Date.now(),
        senderRole: 'employer',
        senderId: org ? org.id : 'root-admin',
        senderName: reviewer,
        text: `📅 Interview Scheduled: ${schedule.date} at ${schedule.time} (${app.interviewSchedule.mode}) | Venue/Link: ${app.interviewSchedule.venue}. ${app.interviewSchedule.notes}`,
        time: new Date().toISOString()
      });
      saveState(st);
      pushNotification(
        'employee',
        app.employeeId,
        `Interview Scheduled — ${app.company}`,
        `${app.jobTitle} on ${schedule.date} at ${schedule.time} (${app.interviewSchedule.mode}). Download calendar invite in My Applications!`,
        `employee-applications.html?chat=${encodeURIComponent(appId)}`
      );
      logActivity('INTERVIEW', reviewer, `Scheduled ${app.interviewSchedule.mode} interview for ${app.employeeName} on ${schedule.date}`);
      return { ok: true, application: app };
    },
    // Employee Job Alerts & Saved Searches
    getMyJobAlerts: () => {
      const emp = getCurrentEmployee();
      if (!emp) return [];
      return (getState().jobAlerts || []).filter((a) => a.employeeId === emp.id);
    },
    saveJobAlert: (alertData) => {
      const emp = getCurrentEmployee();
      if (!emp) return { ok: false, error: 'Please sign in as an Employee to save Job Alerts.' };
      const st = getState();
      st.jobAlerts = st.jobAlerts || [];
      const newAlert = {
        id: 'alert-' + Date.now(),
        employeeId: emp.id,
        label: alertData.label || 'Custom Job Alert',
        keyword: alertData.keyword || '',
        category: alertData.category || '',
        workMode: alertData.workMode || '',
        type: alertData.type || '',
        channel: alertData.channel || 'In-App + Email/WhatsApp',
        active: true,
        createdAt: new Date().toISOString()
      };
      st.jobAlerts.unshift(newAlert);
      saveState(st);
      logActivity('ALERT', `${emp.name} (Employee)`, `Created job alert: "${newAlert.label}"`);
      return { ok: true, alert: newAlert };
    },
    deleteJobAlert: (alertId) => {
      const emp = getCurrentEmployee();
      if (!emp) return false;
      const st = getState();
      st.jobAlerts = (st.jobAlerts || []).filter((a) => !(a.id === alertId && a.employeeId === emp.id));
      saveState(st);
      return true;
    },
    // Company Branding & Employee Reviews
    getCompanyReviews: (companyName) => {
      const list = getState().companyReviews || [];
      if (!companyName) return list;
      const key = companyName.trim().toLowerCase();
      return list.filter((r) => r.companyKey.toLowerCase().includes(key) || key.includes(r.companyKey.toLowerCase()));
    },
    addCompanyReview: (companyKey, rating, pros, cons, roleLabel) => {
      const emp = getCurrentEmployee();
      if (!emp) return { ok: false, error: 'Please sign in as an Employee to submit a verified company review.' };
      const st = getState();
      st.companyReviews = st.companyReviews || [];
      st.companyReviews.unshift({
        id: 'rev-' + Date.now(),
        companyKey: companyKey.trim(),
        authorName: emp.name,
        authorRole: roleLabel || `${emp.qualification} • ${emp.trade}`,
        rating: Math.max(1, Math.min(5, Number(rating) || 5)),
        pros: pros.trim(),
        cons: cons.trim(),
        date: new Date().toISOString().slice(0, 10)
      });
      saveState(st);
      logActivity('REVIEW', `${emp.name} (Employee)`, `Submitted ${rating}★ company review for ${companyKey}`);
      return { ok: true };
    },
    updateEmployerBranding: (updates) => {
      const org = getCurrentEmployer();
      if (!org) return null;
      const st = getState();
      const target = st.employers.find((o) => o.id === org.id);
      if (!target) return null;
      const allowed = [
        'companyName', 'legalName', 'recruiterName', 'designation', 'phone',
        'industry', 'companyType', 'companySize', 'foundedYear', 'city', 'state',
        'hqAddress', 'branchLocations', 'kycDocType', 'gstin', 'website', 'linkedinUrl',
        'aboutUs', 'benefits', 'teamMembers', 'teamRole', 'logoDataUrl'
      ];
      allowed.forEach((k) => { if (updates[k] !== undefined) target[k] = updates[k]; });
      if (target.companyName) {
        target.initials = target.companyName.split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase() || 'CO';
      }
      if (target.city && target.state) target.location = `${target.city}, ${target.state}`;
      saveState(st);
      const sess = getSession();
      if (sess && sess.role === 'employer' && sess.userId === target.id) {
        sess.name = target.companyName;
        sess.recruiter = target.recruiterName;
        setSession(sess);
      }
      logActivity('BRANDING', target.companyName, 'Updated Employer profile, branding & team details');
      return target;
    },
    INDIAN_STATES,
    populateStateSelect,
    saveOriginalCvFile,
    loadOriginalCvFile,
    renderOriginalCvInto,
    renderProfileAsPdfInto: async (containerEl, profileData) => {
      const p = profileData || {};
      const lines = [
        `${p.name || 'Candidate'} — ${p.title || ''}`,
        `Contact: ${p.phone || ''} | ${p.email || ''} | ${p.location || ''}${p.pinCode ? ' (' + p.pinCode + ')' : ''}`,
        `Qualification: ${p.qualification || ''} in ${p.trade || ''}${p.college ? ' — ' + p.college : ''}${p.passingYear ? ' (' + p.passingYear + ')' : ''}${p.percentage ? ' | ' + p.percentage : ''}`,
        `Experience: ${p.experienceYears || 'Fresher'} | Notice Period: ${p.noticePeriod || 'Immediate'} | Expected Salary: ${p.expectedSalary || 'Negotiable'}`,
        p.napsId ? `NAPS / NATS ID: ${p.napsId}` : '',
        '',
        'CAREER SUMMARY',
        p.summary || 'Technical professional registered on HireBridge India.',
        '',
        'CORE SKILLS',
        (p.skills || []).join(', ') || 'Not specified',
        '',
        p.currentEmployer ? `CURRENT EMPLOYER\n${p.currentRole || ''} at ${p.currentEmployer} (${p.currentStartDate || ''} - Present) ${p.currentCtc ? '| CTC: ' + p.currentCtc : ''}\n${p.currentAchievements || ''}` : '',
        '',
        'WORK EXPERIENCE & TRAINING',
        ...((p.experiences || []).map((e) => `• ${e.role} — ${e.company} (${e.duration})\n  ${e.details || ''}`)),
        '',
        (p.certifications && p.certifications.length) ? 'CERTIFICATIONS\n' + p.certifications.map((c) => `• ${c}`).join('\n') : '',
        '',
        `LANGUAGES: ${(p.languages || ['English', 'Hindi']).join(', ')}`
      ].filter((x) => x !== undefined).join('\n');
      const pdfBlob = await generatePdfBlobFromText(`${p.name || 'Candidate'} — CV`, lines);
      await renderPdfBlobInline(containerEl, pdfBlob, `${(p.name || 'Candidate').replace(/\s+/g, '_')}_CV.pdf`);
    },
    // Phone OTP Quick Sign-In for Employees
    loginEmployeeByOtp: (otpInput) => {
      let pending = null;
      try { pending = JSON.parse(sessionStorage.getItem('hb_reset_employee') || 'null'); } catch (e) {}
      if (!pending) return { ok: false, error: 'Request a 6-digit OTP first.' };
      if (Date.now() > pending.expiresAt) return { ok: false, error: 'OTP expired. Request a new one.' };
      if (String(otpInput || '').trim() !== pending.otp) return { ok: false, error: 'Incorrect 6-digit OTP.' };
      const emp = getState().employees.find((e) => e.id === pending.userId);
      if (!emp) return { ok: false, error: 'Employee account not found.' };
      if (emp.status === 'Suspended') return { ok: false, error: 'Account suspended.' };
      try { sessionStorage.removeItem('hb_reset_employee'); } catch (e) {}
      setSession({ role: 'employee', userId: emp.id, name: emp.name, email: emp.email, loginAt: new Date().toISOString() });
      logActivity('LOGIN', `${emp.name} (Employee)`, 'Signed in via Phone/Email OTP');
      return { ok: true, user: emp };
    },
    computeMatchScore,
    downloadInterviewICS,
    // Role-Isolated Forgot Password OTP Flow (Email OR 10-digit Indian Phone for BOTH Employee & Employer)
    requestPasswordReset: (role, identifier) => {
      const st = getState();
      const list = role === 'employer' ? (st.employers || []) : (st.employees || []);
      const account = list.find((u) => matchesIdentifier(u, identifier));
      if (!account) {
        return {
          ok: false,
          error: role === 'employer'
            ? 'No Employer account found with that work email or HR mobile number.'
            : 'No Employee account found with that registered email or mobile number.'
        };
      }
      const otp = String(Math.floor(100000 + Math.random() * 900000));
      const expiresAt = Date.now() + 5 * 60 * 1000;
      try {
        sessionStorage.setItem('hb_reset_' + role, JSON.stringify({
          userId: account.id,
          email: account.email,
          otp,
          expiresAt
        }));
      } catch (e) {}
      return { ok: true, otp, email: account.email, phone: account.phone || '', name: account.companyName || account.name };
    },
    completePasswordReset: (role, otpInput, newPassword) => {
      if (!newPassword || newPassword.length < 6) {
        return { ok: false, error: 'New password must be at least 6 characters long.' };
      }
      let pending = null;
      try {
        pending = JSON.parse(sessionStorage.getItem('hb_reset_' + role) || 'null');
      } catch (e) {}
      if (!pending) return { ok: false, error: 'No active reset request. Please request a new OTP.' };
      if (Date.now() > pending.expiresAt) return { ok: false, error: 'OTP has expired. Please request a fresh code.' };
      if (String(otpInput || '').trim() !== pending.otp) return { ok: false, error: 'Invalid 6-digit OTP code.' };

      const st = getState();
      const list = role === 'employer' ? (st.employers || []) : (st.employees || []);
      const account = list.find((u) => u.id === pending.userId);
      if (!account) return { ok: false, error: 'Account could not be found.' };
      account.passwordHash = hashPassword(account.email, newPassword);
      saveState(st);
      try { sessionStorage.removeItem('hb_reset_' + role); } catch (e) {}
      logActivity('PASSWORD_RESET', `${account.companyName || account.name} (${role})`, `Completed ${role} password reset via OTP`);
      return { ok: true, email: account.email };
    },

    // Employee Profile (own profile only) & Employer-only Talent Directory (public fields only, NO applied/saved jobs)
    getEmployees: () => {
      if (!isSuperuser()) return [];
      return getState().employees || [];
    },
    getCandidateResumeForEmployer: (empId, fromApplication) => {
      const org = getCurrentEmployer();
      const root = isSuperuser();
      if (!org && !root) return { ok: false, error: 'Only verified Employers can read candidate resumes.' };
      const st = getState();
      const e = (st.employees || []).find((x) => x.id === empId);
      if (!e) return { ok: false, error: 'Candidate profile not found.' };
      if (!root && !fromApplication) {
        if (e.status === 'Suspended' || e.profileVisible === false) {
          return { ok: false, error: 'This candidate has set their profile to private.' };
        }
        if (e.hideFromEmployer && org) {
          const blocked = e.hideFromEmployer.trim().toLowerCase();
          const orgNames = [org.companyName, org.legalName].filter(Boolean).map((s) => s.toLowerCase());
          if (blocked && orgNames.some((n) => n.includes(blocked) || blocked.includes(n))) {
            return { ok: false, error: 'Resume access restricted by candidate privacy settings.' };
          }
        }
      }
      const actor = org ? org.companyName : 'Superuser Root';
      logActivity('RESUME_VIEW', actor, `Opened and read resume of ${e.name} (${e.qualification} - ${e.trade})`);
      if (org) {
        pushNotification(
          'employee',
          e.id,
          `Resume Viewed by ${org.companyName}`,
          `${org.recruiterName} from ${org.companyName} viewed your resume.`,
          `employee-applications.html`
        );
      }
      return {
        ok: true,
        resume: {
          id: e.id,
          name: e.name,
          initials: e.initials || 'EM',
          photoDataUrl: e.photoDataUrl || '',
          title: e.title || `${e.qualification} — ${e.trade}`,
          email: e.email,
          phone: e.phone,
          location: e.location,
          pinCode: e.pinCode || '',
          qualification: e.qualification,
          trade: e.trade,
          college: e.college || '',
          percentage: e.percentage || '',
          passingYear: e.passingYear || '',
          experienceYears: e.experienceYears || 'Fresher',
          currentCtc: e.currentCtc || '',
          expectedSalary: e.expectedSalary || '',
          noticePeriod: e.noticePeriod || e.availability || 'Immediate',
          napsId: e.napsId || '',
          languages: e.languages || ['English', 'Hindi'],
          linkedinUrl: e.linkedinUrl || '',
          portfolioUrl: e.portfolioUrl || '',
          summary: e.summary || '',
          skills: e.skills || [],
          experiences: e.experiences || [],
          certifications: e.certifications || [],
          courses: e.courses || [],
          achievements: e.achievements || [],
          educationDetails: e.educationDetails || [],
          templateStyle: e.templateStyle || 'tpl-modern',
          resumeFile: e.resumeFile || null
        }
      };
    },
    buildFormattedResumeHtml: (p) => {
      const exps = p.experiences || [];
      const certs = p.certifications || [];
      const langs = p.languages || [];
      return `
        <div class="resume-sheet ${p.templateStyle || 'tpl-modern'}">
          <div class="flex-between" style="border-bottom:2px solid var(--border);padding-bottom:0.85rem;margin-bottom:1rem;">
            <div class="flex-gap">
              ${p.photoDataUrl ? `<img src="${p.photoDataUrl}" class="avatar-md" style="object-fit:cover;" alt="" />` : `<div class="avatar-md">${p.initials || 'EM'}</div>`}
              <div>
                <h2 style="font-size:1.4rem;margin-bottom:0.15rem;">${p.name}</h2>
                <div style="color:var(--primary);font-weight:600;font-size:0.92rem;">${p.title}</div>
              </div>
            </div>
            <div style="text-align:right;font-size:0.82rem;color:var(--text-muted);">
              <div><strong>${p.phone}</strong> &bull; ${p.email}</div>
              <div>${p.location}${p.pinCode ? ` (${p.pinCode})` : ''}</div>
              <div>Notice: <strong>${p.noticePeriod}</strong> &bull; Expected: <strong>${p.expectedSalary}</strong></div>
            </div>
          </div>

          <div class="mb-2">
            <h4 style="text-transform:uppercase;font-size:0.78rem;letter-spacing:0.06em;color:var(--text-light);margin-bottom:0.3rem;">Career Summary</h4>
            <p class="text-sm">${p.summary || 'Technical candidate registered on HireBridge India.'}</p>
          </div>

          <div class="mb-2">
            <h4 style="text-transform:uppercase;font-size:0.78rem;letter-spacing:0.06em;color:var(--text-light);margin-bottom:0.3rem;">Education &amp; Trade</h4>
            <div class="text-sm"><strong>${p.qualification} in ${p.trade}</strong>${p.college ? ` — ${p.college}` : ''}</div>
            <div class="text-sm text-muted">
              Passing Year: ${p.passingYear || 'N/A'}${p.percentage ? ` • Score: ${p.percentage}` : ''} • Experience: ${p.experienceYears}${p.currentCtc ? ` • Current CTC: ${p.currentCtc}` : ''}${p.napsId ? ` • NAPS/NATS: ${p.napsId}` : ''}
            </div>
          </div>

          <div class="mb-2">
            <h4 style="text-transform:uppercase;font-size:0.78rem;letter-spacing:0.06em;color:var(--text-light);margin-bottom:0.3rem;">Core Skills</h4>
            <div class="tags">${(p.skills || []).map((s) => `<span class="tag">${s}</span>`).join('') || '<span class="text-sm text-muted">Not listed</span>'}</div>
          </div>

          ${exps.length ? `
            <div class="mb-2">
              <h4 style="text-transform:uppercase;font-size:0.78rem;letter-spacing:0.06em;color:var(--text-light);margin-bottom:0.3rem;">Work Experience &amp; Training</h4>
              ${exps.map((e) => `
                <div style="margin-bottom:0.55rem;">
                  <div class="flex-between text-sm"><strong>${e.role} — ${e.company}</strong><span class="text-muted">${e.duration}</span></div>
                  ${e.details ? `<p class="text-sm text-muted">${e.details}</p>` : ''}
                </div>
              `).join('')}
            </div>
          ` : ''}

          ${certs.length ? `
            <div class="mb-2">
              <h4 style="text-transform:uppercase;font-size:0.78rem;letter-spacing:0.06em;color:var(--text-light);margin-bottom:0.3rem;">Certifications</h4>
              <ul class="text-sm text-muted">${certs.map((c) => `<li>&#10003; ${c}</li>`).join('')}</ul>
            </div>
          ` : ''}

          ${(p.courses && p.courses.length) ? `
            <div class="mb-2">
              <h4 style="text-transform:uppercase;font-size:0.78rem;letter-spacing:0.06em;color:var(--text-light);margin-bottom:0.3rem;">Courses &amp; Training</h4>
              <ul class="text-sm text-muted">${p.courses.map((c) => `<li>&bull; ${c}</li>`).join('')}</ul>
            </div>
          ` : ''}

          ${(p.achievements && p.achievements.length) ? `
            <div class="mb-2">
              <h4 style="text-transform:uppercase;font-size:0.78rem;letter-spacing:0.06em;color:var(--text-light);margin-bottom:0.3rem;">Achievements &amp; Awards</h4>
              <ul class="text-sm text-muted">${p.achievements.map((a) => `<li>&#9733; ${a}</li>`).join('')}</ul>
            </div>
          ` : ''}

          <div class="flex-between text-sm text-muted" style="border-top:1px solid var(--border);padding-top:0.65rem;">
            <span><strong>Languages:</strong> ${langs.length ? langs.join(', ') : 'English, Hindi'}</span>
            <span class="flex-gap">
              ${p.linkedinUrl ? `<a href="${p.linkedinUrl}" target="_blank" rel="noopener" style="color:var(--primary);text-decoration:underline;">LinkedIn &#8599;</a>` : ''}
              ${p.portfolioUrl ? `<a href="${p.portfolioUrl}" target="_blank" rel="noopener" style="color:var(--primary);text-decoration:underline;">Portfolio &#8599;</a>` : ''}
            </span>
          </div>
        </div>
      `;
    },
    getPublicTalentProfiles: () => {
      const org = getCurrentEmployer();
      const root = isSuperuser();
      if (!org && !root) return [];
      const orgNames = org ? [org.companyName, org.legalName].filter(Boolean).map((s) => s.toLowerCase()) : [];
      return (getState().employees || [])
        .filter((e) => {
          if (e.status === 'Suspended') return false;
          if (!root && e.profileVisible === false) return false;
          // Enforce Employee "Hide Profile from Current Employer" privacy setting
          if (!root && e.hideFromEmployer && orgNames.length) {
            const blocked = e.hideFromEmployer.trim().toLowerCase();
            if (blocked && orgNames.some((n) => n.includes(blocked) || blocked.includes(n))) return false;
          }
          return true;
        })
        .map((e) => ({
          id: e.id,
          name: e.name,
          initials: e.initials,
          photoDataUrl: e.photoDataUrl || '',
          title: e.title,
          qualification: e.qualification,
          trade: e.trade,
          passingYear: e.passingYear,
          experienceYears: e.experienceYears,
          city: e.city,
          state: e.state,
          pinCode: e.pinCode || '',
          location: e.location,
          availability: e.availability,
          noticePeriod: e.noticePeriod || e.availability || 'Immediate',
          immediatelyAvailable: e.immediatelyAvailable !== false,
          currentCtc: e.currentCtc || '',
          expectedSalary: e.expectedSalary,
          languages: e.languages || ['English', 'Hindi'],
          linkedinUrl: e.linkedinUrl || '',
          portfolioUrl: e.portfolioUrl || '',
          preferredWorkMode: e.preferredWorkMode || 'On-site',
          napsId: e.napsId ? 'Registered' : 'Not Linked',
          summary: e.summary,
          skills: e.skills || [],
          email: e.email,
          phone: e.phone
          // Private fields excluded: passwordHash, savedJobIds, job applications, hideFromEmployer
        }));
    },
    updateEmployeeProfile: (empId, updates) => {
      const activeEmp = getCurrentEmployee();
      if (!isSuperuser() && (!activeEmp || activeEmp.id !== empId)) {
        return null;
      }
      const st = getState();
      const emp = st.employees.find((e) => e.id === empId);
      if (!emp) return null;
      const safeFields = [
        'name', 'title', 'qualification', 'trade', 'college', 'percentage', 'educationDetails',
        'city', 'state', 'pinCode', 'phone', 'availability', 'noticePeriod',
        'employmentStatus', 'currentEmployer', 'currentRole', 'currentDepartment',
        'currentWorkLocation', 'currentStartDate', 'lastWorkingDay', 'currentAchievements',
        'immediatelyAvailable', 'currentCtc', 'experienceYears', 'expectedSalary',
        'passingYear', 'napsId', 'skills', 'languages', 'linkedinUrl', 'portfolioUrl',
        'preferredRoles', 'preferredLocations', 'willingToRelocate', 'preferredWorkMode',
        'preferredEmploymentType', 'hideFromEmployer', 'profileVisible',
        'defaultCoverLetter', 'photoDataUrl', 'summary',
        'experiences', 'certifications', 'courses', 'achievements',
        'templateStyle', 'resumeAccentColor', 'resumeFile'
      ];
      safeFields.forEach((k) => {
        if (updates[k] !== undefined) emp[k] = updates[k];
      });
      emp.initials = emp.name.split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase() || 'EM';
      emp.location = emp.city && emp.state ? `${emp.city}, ${emp.state}` : (emp.location || '');
      saveState(st);
      const sess = getSession();
      if (sess && sess.role === 'employee' && sess.userId === emp.id) {
        sess.name = emp.name;
        setSession(sess);
      }
      logActivity('PROFILE', `${emp.name} (Employee)`, 'Updated own employee resume profile & skills');
      return emp;
    },
    getEmployers: () => {
      if (!isSuperuser()) return [];
      return getState().employers || [];
    },
    getShortlistedTalent: () => {
      const org = getCurrentEmployer();
      if (!org && !isSuperuser()) return [];
      const activeOrg = org || getState().employers[0];
      return activeOrg ? (activeOrg.shortlistedEmployeeIds || []) : [];
    },
    toggleShortlistTalent: (empId) => {
      const orgSession = getCurrentEmployer();
      const root = isSuperuser();
      if (!orgSession && !root) {
        return { ok: false, error: 'Only logged-in Employers can shortlist candidates.' };
      }
      const st = getState();
      const org = orgSession
        ? st.employers.find((o) => o.id === orgSession.id)
        : st.employers[0];
      if (!org) return { ok: false, error: 'Employer account not found.' };
      org.shortlistedEmployeeIds = org.shortlistedEmployeeIds || [];
      const idx = org.shortlistedEmployeeIds.indexOf(empId);
      let added;
      if (idx >= 0) {
        org.shortlistedEmployeeIds.splice(idx, 1);
        added = false;
      } else {
        org.shortlistedEmployeeIds.push(empId);
        added = true;
      }
      saveState(st);
      const emp = st.employees.find((e) => e.id === empId);
      if (emp) {
        logActivity('SHORTLIST', org.companyName, `${added ? 'Shortlisted' : 'Removed shortlist for'} candidate ${emp.name}`);
      }
      return { ok: true, added };
    },
    sendInterviewInvite: (empId) => {
      const org = getCurrentEmployer();
      const root = isSuperuser();
      if (!org && !root) {
        return { ok: false, error: 'Only logged-in Employers can send interview invites.' };
      }
      const emp = (getState().employees || []).find((e) => e.id === empId);
      if (!emp) return { ok: false, error: 'Candidate not found.' };
      const actor = org ? org.companyName : 'Superuser Root';
      pushNotification(
        'employee',
        emp.id,
        `Interview Invite from ${actor}`,
        `${actor} viewed your talent profile and sent you a direct walk-in / interview invite!`,
        `employee-profile.html`
      );
      logActivity('INVITE', actor, `Sent interview invite to ${emp.name}`);
      return { ok: true, candidateName: emp.name };
    },
    getMyNotifications,
    markNotificationsRead,

    // Superuser Admin Management Controls
    setAccountStatus: (role, id, status) => {
      const st = getState();
      const list = role === 'employer' ? st.employers : st.employees;
      const item = list.find((x) => x.id === id);
      if (!item) return;
      item.status = status;
      saveState(st);
      logActivity('ADMIN', 'Superuser Root', `Set ${role} "${item.companyName || item.name}" account status to ${status}`);
    },
    verifyEmployer: (id, verified) => {
      const st = getState();
      const org = st.employers.find((o) => o.id === id);
      if (!org) return;
      org.verified = verified;
      saveState(st);
      logActivity('ADMIN', 'Superuser Root', `${verified ? 'Verified' : 'Unverified'} employer "${org.companyName}"`);
    },
    deleteAccount: (role, id) => {
      const st = getState();
      if (role === 'employer') {
        const org = st.employers.find((o) => o.id === id);
        st.employers = st.employers.filter((o) => o.id !== id);
        saveState(st);
        if (org) logActivity('ADMIN', 'Superuser Root', `Deleted employer account "${org.companyName}"`);
      } else {
        const emp = st.employees.find((e) => e.id === id);
        st.employees = st.employees.filter((e) => e.id !== id);
        saveState(st);
        if (emp) logActivity('ADMIN', 'Superuser Root', `Deleted employee account "${emp.name}"`);
      }
    }
  };
})();
