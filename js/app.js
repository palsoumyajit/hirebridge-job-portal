/* HireBridge Job Portal - Shared Data, Navigation, and Interactive Helpers */
(function () {
  const STORAGE_KEYS = {
    jobs: 'hirebridge_jobs_v1',
    savedJobs: 'hirebridge_saved_jobs_v1',
    applications: 'hirebridge_applications_v1',
    profile: 'hirebridge_employee_profile_v1',
    applicants: 'hirebridge_employer_applicants_v1',
    shortlisted: 'hirebridge_shortlisted_talent_v1'
  };

  const DEFAULT_JOBS = [
    {
      id: 'job-101',
      title: 'Senior Frontend Engineer',
      company: 'NovaCloud Technologies',
      initials: 'NC',
      location: 'Austin, TX (Hybrid)',
      type: 'Full-Time',
      category: 'Engineering',
      salary: '$125,000 - $150,000',
      experience: '4+ years',
      posted: '2 days ago',
      skills: ['JavaScript', 'React', 'TypeScript', 'CSS'],
      description: 'Lead the design system and customer-facing web dashboards for our cloud observability platform.'
    },
    {
      id: 'job-102',
      title: 'Product Designer (UI/UX)',
      company: 'BrightPath Health',
      initials: 'BP',
      location: 'Remote (US)',
      type: 'Full-Time',
      category: 'Design',
      salary: '$105,000 - $130,000',
      experience: '3+ years',
      posted: '1 day ago',
      skills: ['Figma', 'User Research', 'Prototyping', 'Design Systems'],
      description: 'Craft intuitive patient and clinician portals that simplify digital healthcare scheduling.'
    },
    {
      id: 'job-103',
      title: 'Data Analyst',
      company: 'FinMetric Solutions',
      initials: 'FM',
      location: 'New York, NY',
      type: 'Full-Time',
      category: 'Data & Analytics',
      salary: '$90,000 - $112,000',
      experience: '2+ years',
      posted: '3 days ago',
      skills: ['SQL', 'Python', 'Power BI', 'Excel'],
      description: 'Transform transaction datasets into executive dashboards and revenue forecasting models.'
    },
    {
      id: 'job-104',
      title: 'Digital Marketing Specialist',
      company: 'GreenLeaf Commerce',
      initials: 'GL',
      location: 'Chicago, IL (Hybrid)',
      type: 'Full-Time',
      category: 'Marketing',
      salary: '$72,000 - $88,000',
      experience: '2+ years',
      posted: '4 days ago',
      skills: ['SEO', 'Google Ads', 'Content Strategy', 'Analytics'],
      description: 'Own paid acquisition campaigns, lifecycle email journeys, and conversion optimization.'
    },
    {
      id: 'job-105',
      title: 'Backend Node.js Developer',
      company: 'NovaCloud Technologies',
      initials: 'NC',
      location: 'Remote',
      type: 'Contract',
      category: 'Engineering',
      salary: '$65 - $85 / hr',
      experience: '3+ years',
      posted: '5 days ago',
      skills: ['Node.js', 'PostgreSQL', 'REST APIs', 'Docker'],
      description: 'Build reliable microservice APIs and event-driven workers for high-throughput telemetry.'
    },
    {
      id: 'job-106',
      title: 'HR & Talent Operations Coordinator',
      company: 'Apex Logistics Group',
      initials: 'AL',
      location: 'Seattle, WA',
      type: 'Part-Time',
      category: 'Human Resources',
      salary: '$55,000 - $68,000',
      experience: '1+ years',
      posted: '6 days ago',
      skills: ['Recruiting', 'Onboarding', 'HRIS', 'Communication'],
      description: 'Coordinate candidate interviews, onboarding documentation, and employee engagement events.'
    }
  ];

  const DEFAULT_APPLICATIONS = [
    {
      id: 'app-1',
      jobId: 'job-101',
      jobTitle: 'Senior Frontend Engineer',
      company: 'NovaCloud Technologies',
      location: 'Austin, TX (Hybrid)',
      appliedDate: '2026-12-20',
      status: 'Interview Scheduled',
      note: 'Technical panel scheduled for Jan 4 at 10:30 AM.'
    },
    {
      id: 'app-2',
      jobId: 'job-102',
      jobTitle: 'Product Designer (UI/UX)',
      company: 'BrightPath Health',
      location: 'Remote (US)',
      appliedDate: '2026-12-23',
      status: 'Under Review',
      note: 'Hiring manager reviewing portfolio submission.'
    },
    {
      id: 'app-3',
      jobId: 'job-103',
      jobTitle: 'Data Analyst',
      company: 'FinMetric Solutions',
      location: 'New York, NY',
      appliedDate: '2026-12-12',
      status: 'Offer',
      note: 'Verbal offer received; reviewing compensation package.'
    }
  ];

  const DEFAULT_PROFILE = {
    name: 'Aarav Sharma',
    initials: 'AS',
    title: 'Full-Stack Web Developer',
    location: 'Austin, TX (Open to Remote)',
    email: 'aarav.sharma@example.com',
    phone: '+1 (512) 555-0194',
    experienceYears: '5 Years',
    availability: 'Available in 2 Weeks',
    expectedSalary: '$120,000 / year',
    summary: 'Product-minded web engineer with 5+ years building responsive web applications, accessible design systems, and scalable REST APIs for SaaS teams.',
    skills: ['JavaScript', 'TypeScript', 'React', 'Node.js', 'SQL', 'HTML/CSS', 'Git', 'UI/UX']
  };

  const DEFAULT_EMPLOYER_APPLICANTS = [
    {
      id: 'cand-1',
      name: 'Aarav Sharma',
      role: 'Senior Frontend Engineer',
      experience: '5 yrs',
      match: '94%',
      applied: 'Dec 26, 2026',
      status: 'Shortlisted'
    },
    {
      id: 'cand-2',
      name: 'Maya Patel',
      role: 'Senior Frontend Engineer',
      experience: '6 yrs',
      match: '91%',
      applied: 'Dec 25, 2026',
      status: 'New'
    },
    {
      id: 'cand-3',
      name: 'Lucas Fernandez',
      role: 'Backend Node.js Developer',
      experience: '4 yrs',
      match: '88%',
      applied: 'Dec 24, 2026',
      status: 'Interview'
    },
    {
      id: 'cand-4',
      name: 'Chloe Kim',
      role: 'Product Designer (UI/UX)',
      experience: '5 yrs',
      match: '96%',
      applied: 'Dec 22, 2026',
      status: 'Shortlisted'
    }
  ];

  const TALENT_DIRECTORY = [
    {
      id: 'emp-1',
      name: 'Aarav Sharma',
      initials: 'AS',
      title: 'Full-Stack Web Developer',
      category: 'Engineering',
      location: 'Austin, TX',
      availability: '2 Weeks Notice',
      experience: '5 years',
      expectedSalary: '$120k',
      skills: ['React', 'Node.js', 'TypeScript', 'PostgreSQL'],
      bio: 'Builds fast, maintainable SaaS dashboards and API platforms with strong attention to accessibility and performance.',
      education: 'B.S. Computer Science, UT Austin',
      highlights: ['Reduced dashboard load time by 42%', 'Mentored 4 junior frontend engineers']
    },
    {
      id: 'emp-2',
      name: 'Maya Patel',
      initials: 'MP',
      title: 'Lead UI/UX Product Designer',
      category: 'Design',
      location: 'San Francisco, CA (Remote)',
      availability: 'Immediate',
      experience: '6 years',
      expectedSalary: '$132k',
      skills: ['Figma', 'Design Systems', 'User Testing', 'Prototyping'],
      bio: 'Specializes in enterprise B2B design systems and high-conversion onboarding experiences for health and fintech products.',
      education: 'B.F.A. Interaction Design, CCA',
      highlights: ['Shipped unified design system across 6 apps', 'Improved activation rate by 28%']
    },
    {
      id: 'emp-3',
      name: 'Lucas Fernandez',
      initials: 'LF',
      title: 'Backend & Cloud Engineer',
      category: 'Engineering',
      location: 'Denver, CO (Remote)',
      availability: '1 Month Notice',
      experience: '4 years',
      expectedSalary: '$118k',
      skills: ['Node.js', 'Python', 'AWS', 'Docker', 'SQL'],
      bio: 'Focused on resilient distributed APIs, CI/CD automation, and cost-effective cloud architecture.',
      education: 'B.S. Software Engineering, CU Boulder',
      highlights: ['Scaled API to 40M monthly requests', 'Cut cloud compute spend by 23%']
    },
    {
      id: 'emp-4',
      name: 'Sophia Chen',
      initials: 'SC',
      title: 'Senior Data Analyst',
      category: 'Data & Analytics',
      location: 'New York, NY',
      availability: 'Immediate',
      experience: '5 years',
      expectedSalary: '$110k',
      skills: ['SQL', 'Python', 'Tableau', 'Power BI', 'Statistics'],
      bio: 'Turns product and financial metrics into clear strategic insights for executive and growth teams.',
      education: 'M.S. Data Analytics, NYU',
      highlights: ['Automated 15 weekly financial reports', 'Built churn prediction model with 87% precision']
    },
    {
      id: 'emp-5',
      name: 'Daniel Brooks',
      initials: 'DB',
      title: 'Growth Marketing Manager',
      category: 'Marketing',
      location: 'Chicago, IL',
      availability: '2 Weeks Notice',
      experience: '7 years',
      expectedSalary: '$105k',
      skills: ['SEO', 'Paid Search', 'HubSpot', 'Lifecycle Email'],
      bio: 'Data-driven marketer experienced in B2B lead generation, content strategy, and funnel optimization.',
      education: 'B.A. Marketing, University of Illinois',
      highlights: ['Grew organic traffic by 3.2x in 18 months', 'Managed $600k annual paid budget']
    },
    {
      id: 'emp-6',
      name: 'Priya Nair',
      initials: 'PN',
      title: 'People Operations & HR Partner',
      category: 'Human Resources',
      location: 'Seattle, WA (Hybrid)',
      availability: 'Immediate',
      experience: '4 years',
      expectedSalary: '$86k',
      skills: ['Talent Acquisition', 'HRIS', 'Onboarding', 'Employee Relations'],
      bio: 'Helps fast-growing startups build structured hiring pipelines, inclusive onboarding, and strong retention programs.',
      education: 'B.A. Organizational Psychology, UW',
      highlights: ['Reduced time-to-hire from 48 to 26 days', 'Onboarded 90+ remote employees smoothly']
    }
  ];

  function readStore(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : JSON.parse(JSON.stringify(fallback));
    } catch (e) {
      return JSON.parse(JSON.stringify(fallback));
    }
  }

  function writeStore(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
      // Ignore storage quota errors in private mode
    }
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
    toast._timer = setTimeout(() => toast.classList.remove('show'), 2800);
  }

  function renderHeaderFooter(activePage) {
    const isEmployee = ['employee-profile', 'employee-applications', 'employee-directory'].includes(activePage);
    const isEmployer = ['employer-dashboard', 'employer-post-job'].includes(activePage);

    const headerHtml = `
      <header class="site-header">
        <div class="container nav-inner">
          <a href="index.html" class="brand">
            <span class="brand-mark">HB</span>
            <span>HireBridge</span>
          </a>

          <button class="mobile-toggle" id="mobileMenuBtn" aria-label="Toggle Menu">&#9776;</button>

          <nav class="nav-links" id="mainNavLinks">
            <a href="index.html" class="nav-link ${activePage === 'index' ? 'active' : ''}">Jobs</a>

            <div class="nav-item">
              <button type="button" class="dropdown-toggle ${isEmployee ? 'active' : ''}">
                Employees &#9662;
              </button>
              <div class="dropdown-menu">
                <a href="employee-profile.html" class="${activePage === 'employee-profile' ? 'active' : ''}">
                  <strong>My Employee Profile</strong>
                  <span class="sub">Resume, skills &amp; bio details</span>
                </a>
                <a href="employee-applications.html" class="${activePage === 'employee-applications' ? 'active' : ''}">
                  <strong>My Applications</strong>
                  <span class="sub">Track applications &amp; saved jobs</span>
                </a>
                <a href="employee-directory.html" class="${activePage === 'employee-directory' ? 'active' : ''}">
                  <strong>Talent Directory</strong>
                  <span class="sub">Browse employee profiles</span>
                </a>
              </div>
            </div>

            <div class="nav-item">
              <button type="button" class="dropdown-toggle ${isEmployer ? 'active' : ''}">
                Employers &#9662;
              </button>
              <div class="dropdown-menu">
                <a href="employer-dashboard.html" class="${activePage === 'employer-dashboard' ? 'active' : ''}">
                  <strong>Employer Dashboard</strong>
                  <span class="sub">Company profile &amp; applicants</span>
                </a>
                <a href="employer-post-job.html" class="${activePage === 'employer-post-job' ? 'active' : ''}">
                  <strong>Post a Job</strong>
                  <span class="sub">Publish a new opening</span>
                </a>
              </div>
            </div>

            <a href="pricing.html" class="nav-link ${activePage === 'pricing' ? 'active' : ''}">Pricing</a>
            <a href="about.html" class="nav-link ${activePage === 'about' ? 'active' : ''}">About</a>
            <a href="support.html" class="nav-link ${activePage === 'support' ? 'active' : ''}">Support</a>
            <a href="resources.html" class="nav-link ${activePage === 'resources' ? 'active' : ''}">Resources</a>
          </nav>

          <div class="nav-actions">
            <a href="employee-profile.html" class="btn btn-outline btn-sm">My Profile</a>
            <a href="employer-post-job.html" class="btn btn-primary btn-sm">Post a Job</a>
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
                <span>HireBridge</span>
              </a>
              <p class="text-sm" style="color:#94a3b8;max-width:300px;">
                Connecting skilled professionals with verified employers through transparent job listings, rich candidate profiles, and simple hiring tools.
              </p>
            </div>

            <div>
              <h4 class="footer-heading">For Employees (3 Pages)</h4>
              <ul class="footer-links">
                <li><a href="employee-profile.html">Employee Profile &amp; Resume</a></li>
                <li><a href="employee-applications.html">Applications &amp; Saved Jobs</a></li>
                <li><a href="employee-directory.html">Employee Talent Directory</a></li>
              </ul>
            </div>

            <div>
              <h4 class="footer-heading">For Employers (2 Pages)</h4>
              <ul class="footer-links">
                <li><a href="employer-dashboard.html">Employer Dashboard</a></li>
                <li><a href="employer-post-job.html">Post a New Job</a></li>
              </ul>
            </div>

            <div>
              <h4 class="footer-heading">Platform &amp; Support (5 Pages)</h4>
              <ul class="footer-links">
                <li><a href="index.html">Home &amp; Job Listings</a></li>
                <li><a href="about.html">About HireBridge</a></li>
                <li><a href="pricing.html">Pricing &amp; Plans</a></li>
                <li><a href="support.html">Help &amp; Support Center</a></li>
                <li><a href="resources.html">Career Resources &amp; Policies</a></li>
              </ul>
            </div>
          </div>

          <div class="footer-bottom">
            <span>&copy; 2026 HireBridge Job Portal. All rights reserved.</span>
            <span>10-Page Job Portal &bull; Built for Employees &amp; Employers</span>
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
      mobileBtn.addEventListener('click', () => {
        navLinks.classList.toggle('mobile-open');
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
    });
  }

  window.HireBridge = {
    renderLayout: renderHeaderFooter,
    showToast,
    getJobs: () => readStore(STORAGE_KEYS.jobs, DEFAULT_JOBS),
    saveJobs: (jobs) => writeStore(STORAGE_KEYS.jobs, jobs),
    getSavedJobIds: () => readStore(STORAGE_KEYS.savedJobs, ['job-104']),
    toggleSaveJob: (jobId) => {
      const saved = readStore(STORAGE_KEYS.savedJobs, ['job-104']);
      const idx = saved.indexOf(jobId);
      let isSaved;
      if (idx >= 0) {
        saved.splice(idx, 1);
        isSaved = false;
      } else {
        saved.push(jobId);
        isSaved = true;
      }
      writeStore(STORAGE_KEYS.savedJobs, saved);
      return isSaved;
    },
    getApplications: () => readStore(STORAGE_KEYS.applications, DEFAULT_APPLICATIONS),
    addApplication: (job, coverNote) => {
      const apps = readStore(STORAGE_KEYS.applications, DEFAULT_APPLICATIONS);
      if (apps.some((a) => a.jobId === job.id)) {
        return false;
      }
      const today = new Date().toISOString().slice(0, 10);
      apps.unshift({
        id: 'app-' + Date.now(),
        jobId: job.id,
        jobTitle: job.title,
        company: job.company,
        location: job.location,
        appliedDate: today,
        status: 'Applied',
        note: coverNote || 'Application submitted via HireBridge.'
      });
      writeStore(STORAGE_KEYS.applications, apps);
      return true;
    },
    withdrawApplication: (appId) => {
      const apps = readStore(STORAGE_KEYS.applications, DEFAULT_APPLICATIONS).filter((a) => a.id !== appId);
      writeStore(STORAGE_KEYS.applications, apps);
      return apps;
    },
    getProfile: () => readStore(STORAGE_KEYS.profile, DEFAULT_PROFILE),
    saveProfile: (profile) => writeStore(STORAGE_KEYS.profile, profile),
    getEmployerApplicants: () => readStore(STORAGE_KEYS.applicants, DEFAULT_EMPLOYER_APPLICANTS),
    saveEmployerApplicants: (list) => writeStore(STORAGE_KEYS.applicants, list),
    getTalentDirectory: () => TALENT_DIRECTORY,
    getShortlistedTalent: () => readStore(STORAGE_KEYS.shortlisted, ['emp-1']),
    toggleShortlistTalent: (empId) => {
      const list = readStore(STORAGE_KEYS.shortlisted, ['emp-1']);
      const idx = list.indexOf(empId);
      let added;
      if (idx >= 0) {
        list.splice(idx, 1);
        added = false;
      } else {
        list.push(empId);
        added = true;
      }
      writeStore(STORAGE_KEYS.shortlisted, list);
      return added;
    }
  };
})();
