/**
 * Official Explorer Profile System - Dynamic Multi-User & Google Auth Sync Support
 * Ensures every authenticated Google user has their ACTUAL name, photo, and official designation.
 * Full-screen & Red-White brand aesthetic preserved.
 */
(function () {
  'use strict';

  // Global capture click listener: Intercepts all profile avatar clicks across navbars & menus
  document.addEventListener('click', function (e) {
    const trigger = e.target.closest('#nav-user-profile-anchor, #user-button, #we-unified-user-avatar, .we-user-avatar-btn, .cl-userButtonTrigger, .cl-userButtonBox, [data-clerk-user-button], [data-localization-key*="userButton"], #menu-explorer-profile, .mob-avatar-wrap');
    if (trigger) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      if (window.ExplorerProfile && typeof window.ExplorerProfile.open === 'function') {
        window.ExplorerProfile.open();
      }
    }
  }, true);

  const MY_PROFILE_KEY = 'we_my_profile_v3';

  // Purge legacy default "Explorer" from cached storage so user's authentic name displays
  try {
    const rawProfile = localStorage.getItem(MY_PROFILE_KEY);
    if (rawProfile) {
      const p = JSON.parse(rawProfile);
      if (p && (!p.name || p.name.trim().toLowerCase() === 'explorer')) {
        localStorage.removeItem(MY_PROFILE_KEY);
      }
    }
    const rawSession = localStorage.getItem('we_auth_session');
    if (rawSession) {
      const s = JSON.parse(rawSession);
      if (s && s.name && s.name.trim().toLowerCase() === 'explorer') {
        delete s.name;
        localStorage.setItem('we_auth_session', JSON.stringify(s));
      }
    }
  } catch (e) {}

  // Strict validator to prevent generic placeholder names like "Explorer"
  function isValidName(n) {
    if (!n || typeof n !== 'string') return false;
    const clean = n.trim().toLowerCase();
    return clean.length > 0 &&
           clean !== 'explorer' &&
           clean !== 'weekend explorer' &&
           clean !== 'null' &&
           clean !== 'undefined' &&
           clean !== 'anonymous' &&
           clean !== 'user';
  }

  // Helper: Read session from localStorage if authenticated
  function getStoredSession() {
    try {
      const raw = localStorage.getItem('we_auth_session');
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.authenticated === true) return parsed;
    } catch (e) {}
    return null;
  }

  // Robust extraction of user's genuine name from Google / Clerk authentication & auth inputs
  function getGoogleAuthUserName(user) {
    // 0. Name explicitly entered during authentication on the auth page
    const entered = (
      (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('we_auth_entered_name')) ||
      (typeof localStorage !== 'undefined' && localStorage.getItem('we_auth_entered_name')) ||
      ''
    ).trim();

    if (!user) {
      return isValidName(entered) ? entered : '';
    }

    // 1. External Accounts: Look specifically for Google OAuth account (supporting both camelCase & snake_case)
    if (Array.isArray(user.externalAccounts) && user.externalAccounts.length > 0) {
      for (const acc of user.externalAccounts) {
        if (!acc) continue;
        const dName = (acc.displayName || acc.display_name || acc.fullName || acc.full_name || '').trim();
        if (isValidName(dName) && !dName.includes('@')) return dName;

        const fName = (acc.firstName || acc.first_name || '').trim();
        const lName = (acc.lastName || acc.last_name || '').trim();
        const combo = `${fName} ${lName}`.trim();
        if (isValidName(combo)) return combo;
        if (isValidName(fName)) return fName;

        const uName = (acc.username || '').trim();
        if (isValidName(uName) && !uName.includes('@')) return uName;
      }
    }

    // 2. Direct Clerk fullName / full_name / name
    const directFull = (user.fullName || user.full_name || user.name || '').trim();
    if (isValidName(directFull)) return directFull;

    // 3. Combined firstName + lastName (supporting both camelCase and snake_case)
    const directFirst = (user.firstName || user.first_name || '').trim();
    const directLast = (user.lastName || user.last_name || '').trim();
    const directCombo = `${directFirst} ${directLast}`.trim();
    if (isValidName(directCombo)) return directCombo;
    if (isValidName(directFirst)) return directFirst;
    if (directLast && isValidName(directLast)) return directLast;

    // 4. Entered name during authentication
    if (isValidName(entered)) return entered;

    // 5. Username
    const directUser = (user.username || '').trim();
    if (isValidName(directUser) && !directUser.includes('@')) return directUser;

    // 6. Metadata fields
    const meta = user.unsafeMetadata || user.unsafe_metadata || user.publicMetadata || user.public_metadata;
    if (meta && typeof meta === 'object') {
      const metaName = (meta.name || meta.fullName || meta.full_name || meta.firstName || meta.first_name || '').trim();
      if (isValidName(metaName)) return metaName;
    }

    // 7. Clean name from email address (e.g. gowtham.n@gmail.com -> Gowtham N, sowjanyaganesh2004@gmail.com -> Sowjanya Ganesh)
    const email = (user.primaryEmailAddress && user.primaryEmailAddress.emailAddress)
      || (user.emailAddresses && user.emailAddresses[0] ? user.emailAddresses[0].emailAddress : '')
      || (typeof user.email === 'string' ? user.email : '');
    if (email && email.includes('@')) {
      const prefix = email.split('@')[0].replace(/[._+0-9]/g, ' ').trim();
      if (prefix) {
        const formatted = prefix.split(/\s+/).filter(Boolean).map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
        if (isValidName(formatted)) return formatted;
      }
    }

    return '';
  }
  window.getGoogleAuthUserName = getGoogleAuthUserName;

  // Database Sync Helper: Persists profile data strictly by unique userId (MongoDB, Supabase, Local DB)
  async function syncUserProfileToDatabase(profile) {
    if (!profile || !profile.userId) return;
    try {
      const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1' || window.location.protocol === 'file:';
      const backendHost = isLocal ? 'http://localhost:3000' : '';
      const headers = { 'Content-Type': 'application/json', 'X-Clerk-User-Id': profile.userId };
      if (window.Clerk && window.Clerk.session && window.Clerk.session.id) {
        headers['X-Clerk-Session-Id'] = window.Clerk.session.id;
      }
      fetch(backendHost + '/api/user/sync-profile', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          userId: profile.userId,
          name: profile.name,
          email: profile.email || '',
          imageUrl: profile.imageUrl || '',
          handle: profile.handle || '',
          role: profile.role || '',
          region: profile.region || 'Karnataka, India',
          provider: 'google',
          isCustomName: !!profile.isCustomName
        })
      }).then(res => res.json()).then(data => {
        if (data && data.success) {
          console.log('[ExplorerProfile] Synced to database:', data.profile && data.profile.name);
        }
      }).catch(err => console.warn('[ExplorerProfile DB Sync Warning]', err.message));
    } catch (e) {
      console.warn('[ExplorerProfile DB Sync Exception]', e);
    }
  }

  // Get current user's own profile state (strictly isolated per userId; never leaks previous account)
  function getMyProfileState() {
    if (sessionStorage.getItem('we_explicit_logout') === 'true') {
      return { userId: '', name: '', email: '', imageUrl: '', handle: '', role: 'Traveler', avatar: `<div style="width:100%;height:100%;border-radius:50%;background:linear-gradient(135deg, #7a0e29 0%, #e11d48 100%);color:#fff;display:flex;align-items:center;justify-content:center;font-size:3.2rem;font-weight:800;font-family:'Outfit',sans-serif;">★</div>`, region: 'Karnataka, India', status: 'Signed Out', isSelf: true, isCustomName: false };
    }
    const clerkUser = (window.Clerk && window.Clerk.user) ? window.Clerk.user : null;
    const session = getStoredSession();
    const userId = (clerkUser && clerkUser.id) || (session && session.userId) || '';

    // 1. Fetch user-specific stored profile ONLY matching current userId
    let stored = null;
    if (userId) {
      try {
        const raw = localStorage.getItem('we_profile_' + userId);
        if (raw) stored = JSON.parse(raw);
      } catch (e) {}
    }
    if (!stored) {
      try {
        const raw = localStorage.getItem(MY_PROFILE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && (!userId || parsed.userId === userId)) {
            stored = parsed;
          }
        }
      } catch (e) {}
    }

    // Extract actual name & photo from authenticated Google / Clerk account or entered auth name
    const googleName = clerkUser ? getGoogleAuthUserName(clerkUser) : ((session && session.name) || (stored && stored.name) || '');
    const googleAvatar = (clerkUser && clerkUser.imageUrl) || (session && session.imageUrl) || (stored && stored.imageUrl) || '';
    const email = (clerkUser && clerkUser.primaryEmailAddress ? clerkUser.primaryEmailAddress.emailAddress : '') || (session && session.email) || (stored && stored.email) || '';

    let name = '';
    // Priority: Custom user rename -> Authenticated Google/Clerk name -> Valid Session name -> Stored profile name -> Auth entered name
    if (stored && stored.name && stored.isCustomName && isValidName(stored.name)) {
      name = stored.name;
    } else if (googleName && isValidName(googleName)) {
      name = googleName;
    } else if (session && session.name && isValidName(session.name)) {
      name = session.name;
    } else if (stored && stored.name && isValidName(stored.name)) {
      name = stored.name;
    } else {
      const entered = (
        (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('we_auth_entered_name')) ||
        (typeof localStorage !== 'undefined' && localStorage.getItem('we_auth_entered_name')) ||
        ''
      ).trim();
      if (isValidName(entered)) {
        name = entered;
      }
    }

    const handle = name ? name.toLowerCase().replace(/[^a-z0-9_]/g, '_') : '';

    let avatar = '';
    if (googleAvatar) {
      avatar = `<img src="${googleAvatar}" class="exp-avatar-img" alt="${escapeHtml(name)}" style="width:100%;height:100%;object-fit:cover;border-radius:50%;">`;
    } else if (stored && stored.avatar && !stored.avatar.includes('>E<') && name) {
      avatar = stored.avatar;
    } else if (name) {
      avatar = getAvatarForUser(name);
    } else {
      avatar = `<div style="width:100%;height:100%;border-radius:50%;background:linear-gradient(135deg, #7a0e29 0%, #e11d48 100%);color:#fff;display:flex;align-items:center;justify-content:center;font-size:3.2rem;font-weight:800;font-family:'Outfit',sans-serif;">★</div>`;
    }

    const role = (stored && stored.role && !stored.role.includes('Founder & Lead Developer'))
      ? stored.role
      : (name ? getRoleForUser(name) : 'Verified Traveler & Reviewer');

    const profile = {
      userId: userId,
      name: name,
      email: email,
      imageUrl: googleAvatar,
      handle: handle,
      role: role,
      avatar: avatar,
      region: (stored && stored.region) || 'Karnataka, India',
      status: 'Active & Verified',
      isSelf: true,
      isCustomName: !!(stored && stored.isCustomName)
    };

    // Auto-save and sync to DB if authenticated with genuine name
    if (userId && name && isValidName(name)) {
      saveMyProfileState(profile);
      syncUserProfileToDatabase(profile);
    }

    // If userId or email is available but name is not yet resolved, query backend database
    if ((userId || email) && !name) {
      fetchUserProfileFromDB(userId, email);
    }

    return profile;
  }

  // Asynchronously fetch persistent profile record from server database
  async function fetchUserProfileFromDB(userId, email) {
    try {
      const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1' || window.location.protocol === 'file:';
      const backendHost = isLocal ? 'http://localhost:3000' : '';
      const params = new URLSearchParams();
      if (userId) params.set('userId', userId);
      if (email) params.set('email', email);
      const res = await fetch(`${backendHost}/api/user/profile?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        if (data && data.profile && isValidName(data.profile.name)) {
          const fetchedName = data.profile.name;
          myState.name = fetchedName;
          myState.handle = fetchedName.toLowerCase().replace(/[^a-z0-9_]/g, '_');
          if (data.profile.imageUrl) {
            myState.imageUrl = data.profile.imageUrl;
            myState.avatar = `<img src="${data.profile.imageUrl}" class="exp-avatar-img" alt="${escapeHtml(fetchedName)}" style="width:100%;height:100%;object-fit:cover;border-radius:50%;">`;
          } else {
            myState.avatar = getAvatarForUser(fetchedName);
          }
          saveMyProfileState(myState);
          const overlay = document.getElementById('exp-profile-overlay');
          if (overlay && overlay.classList.contains('open') && currentViewingProfile && currentViewingProfile.isSelf) {
            currentViewingProfile = myState;
            renderProfileModal(currentViewingProfile);
          }
        }
      }
    } catch (e) {}
  }

  function saveMyProfileState(s) {
    try {
      if (s && s.userId) {
        localStorage.setItem('we_profile_' + s.userId, JSON.stringify(s));
      }
      localStorage.setItem(MY_PROFILE_KEY, JSON.stringify(s));
    } catch (e) {}
  }

  let myState = getMyProfileState();
  let currentViewingProfile = myState;

  function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m]);
  }

  // Generate a distinct avatar image or colorful initial badge for each user
  function getAvatarForUser(name, customImg) {
    if (customImg) {
      return `<img src="${customImg}" class="exp-avatar-img" alt="${escapeHtml(name)}" style="width:100%;height:100%;object-fit:cover;border-radius:50%;">`;
    }
    const clean = (name || '').trim().toLowerCase();
    if (clean.includes('divya')) {
      return `<img src="assets/team/divya_badge.png" class="exp-avatar-img" alt="Divya Shettar" style="width:100%;height:100%;object-fit:cover;border-radius:50%;">`;
    }
    if (clean.includes('gowtham') || clean.includes('gautam')) {
      return `<img src="assets/team/gowtham_badge.png" class="exp-avatar-img" alt="Gautam N" style="width:100%;height:100%;object-fit:cover;border-radius:50%;">`;
    }
    if (clean.includes('deekshith') || clean.includes('deekishth')) {
      return `<img src="assets/team/deekishth_badge.png" class="exp-avatar-img" alt="Deekshith KR" style="width:100%;height:100%;object-fit:cover;border-radius:50%;">`;
    }

    // Deterministic colorful avatar gradients based on name
    const palettes = [
      { bg: 'linear-gradient(135deg, #7a0e29 0%, #e11d48 100%)', text: '#ffffff' }, // Crimson
      { bg: 'linear-gradient(135deg, #2563eb 0%, #3b82f6 100%)', text: '#ffffff' }, // Blue
      { bg: 'linear-gradient(135deg, #059669 0%, #10b981 100%)', text: '#ffffff' }, // Emerald
      { bg: 'linear-gradient(135deg, #7c3aed 0%, #8b5cf6 100%)', text: '#ffffff' }, // Purple
      { bg: 'linear-gradient(135deg, #d97706 0%, #f59e0b 100%)', text: '#ffffff' }, // Amber
      { bg: 'linear-gradient(135deg, #0891b2 0%, #06b6d4 100%)', text: '#ffffff' }, // Cyan
      { bg: 'linear-gradient(135deg, #db2777 0%, #ec4899 100%)', text: '#ffffff' }, // Pink
      { bg: 'linear-gradient(135deg, #4f46e5 0%, #6366f1 100%)', text: '#ffffff' }  // Indigo
    ];
    let hash = 0;
    for (let i = 0; i < clean.length; i++) {
      hash = (hash << 5) - hash + clean.charCodeAt(i);
      hash |= 0;
    }
    const palette = palettes[Math.abs(hash) % palettes.length];
    const initial = (name && isValidName(name)) ? name.trim().charAt(0).toUpperCase() : '★';

    return `<div style="width:100%;height:100%;border-radius:50%;background:${palette.bg};color:${palette.text};display:flex;align-items:center;justify-content:center;font-size:3.2rem;font-weight:800;font-family:'Outfit',sans-serif;box-shadow:inset 0 2px 4px rgba(255,255,255,0.3);">${initial}</div>`;
  }

  // Get distinct role for user
  function getRoleForUser(name, customRole) {
    if (customRole) return customRole;
    const clean = (name || '').trim().toLowerCase();
    if (clean.includes('divya')) return 'Co-Founder • Weekend Explore Official';
    if (clean.includes('gowtham') || clean.includes('gautam')) return 'Founder & Lead Developer • Weekend Explore Official';
    if (clean.includes('deekshith') || clean.includes('deekishth')) return 'Co-Founder • Weekend Explore Official';
    return 'Verified Traveler & Reviewer';
  }

  // Render the Profile Modal DOM dynamically for the given user profile
  function renderProfileModal(profile) {
    let overlay = document.getElementById('exp-profile-overlay');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'exp-profile-overlay';
      overlay.className = 'exp-profile-overlay';
      document.body.appendChild(overlay);

      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) {
          window.ExplorerProfile.close();
        }
      });
    }

    const isSelf = !!profile.isSelf;
    const titleText = isSelf ? 'My Official Profile' : `${escapeHtml(profile.name)}'s Profile`;

    overlay.innerHTML = `
      <div class="exp-profile-card exp-profile-fullscreen">
        <!-- Top App Bar -->
        <div class="exp-profile-topbar exp-official-topbar">
          <button type="button" class="exp-profile-back-btn" onclick="window.ExplorerProfile.close()" title="Return to Website">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="15 18 9 12 15 6"></polyline>
            </svg>
          </button>
          <div class="exp-official-title-wrap">
            <span class="exp-official-title">${titleText}</span>
            <span class="exp-official-badge-tag">Verified</span>
          </div>
          <div style="display:flex;align-items:center;gap:8px;">
            ${isSelf ? `
              <button type="button" class="exp-topbar-logout-btn" onclick="window.ExplorerProfile.signOut()" title="Log Out">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
                <span>Log Out</span>
              </button>
            ` : ''}
            <button type="button" class="exp-profile-close-btn" onclick="window.ExplorerProfile.close()" title="Close Profile">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                <line x1="18" y1="6" x2="6" y2="18"></line>
                <line x1="6" y1="6" x2="18" y2="18"></line>
              </svg>
            </button>
          </div>
        </div>

        <!-- Fullscreen Scroll Body -->
        <div class="exp-profile-scroll-body exp-official-body">
          <!-- Official Profile Hero -->
          <div class="exp-official-hero">
            <div class="exp-official-avatar-ring" ${isSelf ? 'onclick="window.ExplorerProfile.promptAvatarChange()" title="Tap to change profile picture"' : ''}>
              <div class="exp-official-avatar-inner" id="exp-render-avatar">
                ${profile.avatar}
              </div>
              ${isSelf ? `
                <button type="button" class="exp-official-avatar-edit-badge" title="Upload new photo" onclick="window.ExplorerProfile.promptAvatarChange()">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path>
                    <circle cx="12" cy="13" r="4"></circle>
                  </svg>
                  
                </button>
              ` : ''}
            </div>

            <div class="exp-official-name-row">
              <h1 class="exp-official-name" id="exp-render-fullname">${escapeHtml(profile.name)}</h1>
              <span class="exp-verified-badge" title="Verified Official Profile">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="#7a0e29">
                  <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/>
                </svg>
              </span>
            </div>

            <div class="exp-official-handle" id="exp-render-handle">@${escapeHtml(profile.handle)}</div>
            <div class="exp-official-role-tag" id="exp-render-role">${escapeHtml(profile.role)}</div>
          </div>

          <!-- Official Account Information Card -->
          <div class="exp-official-card">
            ${profile.email ? `
            <div class="exp-official-row">
              <span class="exp-official-label">Gmail / Email</span>
              <span class="exp-official-val">${escapeHtml(profile.email)}</span>
            </div>` : ''}
            <div class="exp-official-row">
              <span class="exp-official-label">Account Status</span>
              <span class="exp-official-val exp-val-active">
                <span class="exp-active-dot"></span> Active &amp; Verified
              </span>
            </div>
            <div class="exp-official-row">
              <span class="exp-official-label">Designation</span>
              <span class="exp-official-val" id="exp-render-designation">${escapeHtml(profile.role)}</span>
            </div>
            <div class="exp-official-row">
              <span class="exp-official-label">Region</span>
              <span class="exp-official-val">${escapeHtml(profile.region || 'Karnataka, India')}</span>
            </div>
            ${isSelf && window.WeekendUserData ? `
            <div class="exp-official-row" style="cursor:pointer;" onclick="window.ExplorerProfile.close(); if(typeof renderGlobalFavoritesPage==='function') renderGlobalFavoritesPage();">
              <span class="exp-official-label">My Saved Data</span>
              <span class="exp-official-val" style="color:#7a0e29;">${window.WeekendUserData.getFavoriteFoods().length} Favs · ${window.WeekendUserData.getSavedPlaces().length} Places · ${window.WeekendUserData.getSavedPlans().length} Plans →</span>
            </div>` : ''}
          </div>

          <!-- Actions -->
          ${isSelf ? `
            <div class="exp-official-actions">
              <button type="button" class="exp-official-btn-edit" onclick="window.ExplorerProfile.promptAvatarChange()">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path><circle cx="12" cy="13" r="4"></circle></svg>
                <span>Change Photo</span>
              </button>
              <button type="button" class="exp-official-btn-secondary" onclick="window.ExplorerProfile.promptNameChange()">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path></svg>
                <span>Edit Name</span>
              </button>
            </div>
            <div style="margin-top: 12px; width: 100%; max-width: 440px;">
              <button type="button" class="exp-official-btn-logout" onclick="window.ExplorerProfile.signOut()">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
                  <polyline points="16 17 21 12 16 7"></polyline>
                  <line x1="21" y1="12" x2="9" y2="12"></line>
                </svg>
                <span>Log Out</span>
              </button>
            </div>
          ` : `
            <div class="exp-official-actions">
              <button type="button" class="exp-official-btn-edit" style="background:#7a0e29;width:100%;max-width:320px;" onclick="window.ExplorerProfile.close()">
                <span>✓ Verified Community Profile</span>
              </button>
            </div>
          `}

          <!-- Return Button -->
          <div style="margin-top: 24px; width: 100%; max-width: 440px;">
            <button type="button" class="exp-official-return-btn" onclick="window.ExplorerProfile.close()">
              ← Return to Website
            </button>
          </div>
        </div>
      </div>
      <input type="file" id="exp-avatar-file-input" accept="image/*" style="display:none" onchange="window.ExplorerProfile.handleAvatarUpload(event)">
    `;
  }

  // Exposed Global ExplorerProfile API
  window.ExplorerProfile = {
    open: function () {
      if (window.Clerk && window.Clerk.user) {
        this.syncWithClerkUser(window.Clerk.user);
      }
      myState = getMyProfileState();
      myState.isSelf = true;
      currentViewingProfile = myState;
      renderProfileModal(currentViewingProfile);
      const overlay = document.getElementById('exp-profile-overlay');
      if (overlay) overlay.classList.add('open');
      document.body.style.overflow = 'hidden';
      if (window.WeekendHistory) {
        window.WeekendHistory.pushOverlay('profile', () => window.ExplorerProfile.close());
      }
    },

    openForUser: function (userName, meta) {
      if (!userName || !userName.trim()) {
        this.open();
        return;
      }
      const trimmedName = userName.trim();
      const role = (meta && meta.role) || getRoleForUser(trimmedName, meta && meta.tag);
      const region = (meta && meta.location) || 'Karnataka, India';
      const handle = trimmedName.toLowerCase().replace(/[^a-z0-9_]/g, '_');
      const avatar = (meta && meta.img) ? getAvatarForUser(trimmedName, meta.img) : getAvatarForUser(trimmedName);

      // Check if this user is actually the logged in self
      const isSelf = myState && myState.name && myState.name.toLowerCase() === trimmedName.toLowerCase();

      currentViewingProfile = {
        name: trimmedName,
        handle: handle,
        role: role,
        avatar: avatar,
        region: region,
        status: 'Active & Verified',
        isSelf: isSelf
      };

      renderProfileModal(currentViewingProfile);
      const overlay = document.getElementById('exp-profile-overlay');
      if (overlay) overlay.classList.add('open');
      document.body.style.overflow = 'hidden';
      if (window.WeekendHistory) {
        window.WeekendHistory.pushOverlay('profile', () => window.ExplorerProfile.close());
      }
    },

    close: function () {
      const overlay = document.getElementById('exp-profile-overlay');
      if (overlay) overlay.classList.remove('open');
      document.body.style.overflow = '';
      if (window.WeekendHistory) {
        window.WeekendHistory.clearOverlay('profile');
      }
    },

    // Synchronizes authenticated Clerk / Google account data strictly per unique userId
    syncWithClerkUser: function (user) {
      if (!user) return;
      const userId = user.id;
      const email = (user.primaryEmailAddress && user.primaryEmailAddress.emailAddress) ||
                    (user.emailAddresses && user.emailAddresses[0] ? user.emailAddresses[0].emailAddress : '');
      const googleName = getGoogleAuthUserName(user) || (email ? email.split('@')[0] : '');
      if (!googleName || !isValidName(googleName)) return;

      const extAvatar = (Array.isArray(user.externalAccounts) && user.externalAccounts[0])
        ? (user.externalAccounts[0].imageUrl || user.externalAccounts[0].picture || '')
        : '';
      const avatarUrl = extAvatar || user.imageUrl || user.profileImageUrl || '';
      const handle = googleName.toLowerCase().replace(/[^a-z0-9_]/g, '_');

      // Reset to that specific userId's saved profile when switching accounts
      let userStored = null;
      try {
        const rawUserProf = localStorage.getItem('we_profile_' + userId);
        if (rawUserProf) userStored = JSON.parse(rawUserProf);
      } catch (e) {}

      const finalName = (userStored && userStored.isCustomName && isValidName(userStored.name)) ? userStored.name : googleName;
      const finalHandle = finalName.toLowerCase().replace(/[^a-z0-9_]/g, '_');
      const finalImage = avatarUrl || (userStored && userStored.imageUrl) || '';

      myState = {
        userId: userId,
        name: finalName,
        email: email,
        handle: finalHandle,
        imageUrl: finalImage,
        avatar: finalImage
          ? `<img src="${finalImage}" class="exp-avatar-img" alt="${escapeHtml(finalName)}" style="width:100%;height:100%;object-fit:cover;border-radius:50%;">`
          : getAvatarForUser(finalName),
        role: (userStored && userStored.role) || getRoleForUser(finalName),
        region: (userStored && userStored.region) || 'Karnataka, India',
        status: 'Active & Verified',
        isSelf: true,
        isCustomName: !!(userStored && userStored.isCustomName)
      };

      // Persist strictly for this userId & sync profile + isolated data with MongoDB/backend
      saveMyProfileState(myState);
      syncUserProfileToDatabase({
        userId: userId,
        name: myState.name,
        email: email,
        imageUrl: finalImage,
        handle: myState.handle,
        role: myState.role,
        region: myState.region,
        provider: 'google',
        isCustomName: myState.isCustomName
      });
      if (window.WeekendUserData && typeof window.WeekendUserData.hydrateFromServer === 'function') {
        window.WeekendUserData.hydrateFromServer(userId);
      }

      // Update avatar inside circle without overwriting .nav-profile-btn inner structure
      const initial = (finalName && finalName.charAt(0).toUpperCase()) || '★';
      const svgFallback = `<svg viewBox="0 0 24 24" fill="#ffffff" aria-hidden="true"><circle cx="12" cy="8.5" r="4"/><path d="M4.5 20.5c0-4.14 3.36-7.5 7.5-7.5s7.5 3.36 7.5 7.5"/></svg>`;
      document.querySelectorAll('#we-unified-user-avatar .nav-profile-avatar-circle').forEach(el => {
        const base = window.innerWidth <= 768 ? svgFallback : initial;
        el.innerHTML = finalImage
          ? `${base}<img src="${finalImage}" referrerpolicy="no-referrer" onerror="this.style.display='none';" alt="${escapeHtml(finalName)}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;border-radius:50%;">`
          : base;
      });
      document.querySelectorAll('.mob-avatar-wrap').forEach(el => {
        el.style.display = 'flex';
        el.innerHTML = finalImage
          ? `${svgFallback}<img src="${finalImage}" referrerpolicy="no-referrer" onerror="this.style.display='none';" alt="${escapeHtml(finalName)}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;border-radius:50%;">`
          : svgFallback;
      });
      document.querySelectorAll('#mob-nav-signin-btn').forEach(btn => {
        btn.style.display = 'none';
      });

      // If profile overlay is open and showing self, immediately refresh the modal UI
      const overlay = document.getElementById('exp-profile-overlay');
      if (overlay && overlay.classList.contains('open') && currentViewingProfile && currentViewingProfile.isSelf) {
        currentViewingProfile = myState;
        renderProfileModal(currentViewingProfile);
      }
    },

    promptAvatarChange: function () {
      if (!currentViewingProfile || !currentViewingProfile.isSelf) return;
      const fileInp = document.getElementById('exp-avatar-file-input');
      if (fileInp) fileInp.click();
    },

    handleAvatarUpload: function (e) {
      const file = e.target && e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        const dataUrl = ev.target.result;
        myState.avatar = `<img src="${dataUrl}" class="exp-avatar-img" alt="${myState.name}" style="width:100%;height:100%;object-fit:cover;border-radius:50%;">`;
        myState.imageUrl = dataUrl;
        saveMyProfileState(myState);
        currentViewingProfile = myState;
        renderProfileModal(currentViewingProfile);

        // Update avatar circles in navbar safely without breaking button structure
        const svgFallback = `<svg viewBox="0 0 24 24" fill="#ffffff" aria-hidden="true"><circle cx="12" cy="8.5" r="4"/><path d="M4.5 20.5c0-4.14 3.36-7.5 7.5-7.5s7.5 3.36 7.5 7.5"/></svg>`;
        document.querySelectorAll('#we-unified-user-avatar .nav-profile-avatar-circle, .mob-avatar-wrap').forEach(el => {
          if (el.classList.contains('mob-avatar-wrap')) el.style.display = 'flex';
          el.innerHTML = `${svgFallback}<img src="${dataUrl}" referrerpolicy="no-referrer" onerror="this.style.display='none';" alt="${escapeHtml(myState.name)}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;border-radius:50%;">`;
        });

        // Sync with backend database
        if (myState.userId) {
          syncUserProfileToDatabase(myState);
        }
      };
      reader.readAsDataURL(file);
    },

    promptNameChange: function () {
      if (!currentViewingProfile || !currentViewingProfile.isSelf) return;
      const newName = prompt('Enter your official profile name:', myState.name);
      if (newName && newName.trim()) {
        myState.name = newName.trim();
        myState.handle = myState.name.toLowerCase().replace(/[^a-z0-9_]/g, '_');
        myState.isCustomName = true;
        saveMyProfileState(myState);
        currentViewingProfile = myState;
        renderProfileModal(currentViewingProfile);

        // Sync updated name to database
        if (myState.userId) {
          syncUserProfileToDatabase({
            userId: myState.userId,
            name: myState.name,
            email: myState.email || '',
            imageUrl: myState.imageUrl || '',
            handle: myState.handle,
            role: myState.role,
            region: myState.region || 'Karnataka, India',
            provider: 'google'
          });
        }
      }
    },

    syncUI: function () {
      if (currentViewingProfile) renderProfileModal(currentViewingProfile);
    },

    signOut: async function () {
      if (confirm('Are you sure you want to log out of your account?')) {
        this.close();
        localStorage.removeItem(MY_PROFILE_KEY);
        localStorage.removeItem('we_auth_entered_name');
        localStorage.removeItem('weekend_user_name');
        sessionStorage.removeItem('we_auth_entered_name');
        sessionStorage.removeItem('weekend_user_name');
        sessionStorage.removeItem('weekend_explorer_itinerary');
        localStorage.removeItem('we_auth_session');
        sessionStorage.setItem('we_explicit_logout', 'true');
        myState = getMyProfileState();
        currentViewingProfile = myState;

        if (window.WeekendAuth && typeof window.WeekendAuth.signOut === 'function') {
          await window.WeekendAuth.signOut();
        } else if (window.Clerk && typeof window.Clerk.signOut === 'function') {
          try { await window.Clerk.signOut(); } catch (e) {}
        }

        // Dynamically replace Profile space with Sign In button immediately
        if (typeof window.updateAuthUI === 'function') {
          window.updateAuthUI();
        }

        const toast = document.createElement('div');
        toast.textContent = '✓ Successfully logged out';
        toast.style.cssText = 'position:fixed;bottom:32px;left:50%;transform:translateX(-50%);background:#111111;border:1.5px solid #ffffff;color:#fff;padding:10px 24px;border-radius:24px;font-size:0.88rem;font-weight:700;box-shadow:0 8px 24px rgba(0,0,0,0.35);z-index:99999999;';
        document.body.appendChild(toast);
        setTimeout(() => { if (toast.parentNode) toast.parentNode.removeChild(toast); }, 2500);
      }
    },

    // Compatibility stubs for other modules
    togglePrivacy: function () {},
    switchTab: function () {},
    openEditModal: function () { this.promptNameChange(); },
    openNewPostModal: function () { this.promptAvatarChange(); },
    promptAddPlace: function () {},
    addReachedPlace: function () {},
    closeSubmodal: function () {},
    closePostLightbox: function () {}
  };

  // Event listener for global authentication state changes
  window.addEventListener('we-auth-state-changed', function (e) {
    if (e.detail && e.detail.authenticated && e.detail.user) {
      window.ExplorerProfile.syncWithClerkUser(e.detail.user);
    }
  });

  // Watch for Clerk loading and user availability
  function watchClerkForProfile() {
    if (window.Clerk && window.Clerk.loaded) {
      if (window.Clerk.user) {
        window.ExplorerProfile.syncWithClerkUser(window.Clerk.user);
      }
      if (typeof window.Clerk.addListener === 'function' && !window._clerkProfileListenerAttached) {
        window._clerkProfileListenerAttached = true;
        window.Clerk.addListener(({ user }) => {
          if (user) {
            window.ExplorerProfile.syncWithClerkUser(user);
          }
        });
      }
    } else {
      setTimeout(watchClerkForProfile, 150);
    }
  }
  watchClerkForProfile();
})();