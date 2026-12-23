// Supabase client configuration variables.
window.DEFAULT_SUPABASE_URL = "https://kvwjpzowmqhwlehrbxwx.supabase.co";
window.DEFAULT_SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imt2d2pwem93bXFod2xlaHJieHd4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODU5MDgxMzAsImV4cCI6MjEwMTQ4NDEzMH0.k26mTp7V8Hk6pVw1Nn2uhqZcsCUbufgs8EgiyOJ4pWo";

// Teachers choose their school's project with DB Config (PIN). Keep that choice: only fall back to the
// defaults above when nothing has been chosen yet.
try {
  if (!localStorage.getItem('SUPABASE_URL') || !localStorage.getItem('SUPABASE_ANON_KEY')) {
    localStorage.setItem('SUPABASE_URL', window.DEFAULT_SUPABASE_URL);
    localStorage.setItem('SUPABASE_ANON_KEY', window.DEFAULT_SUPABASE_ANON_KEY);
  }
} catch (e) {}
window.SUPABASE_URL = localStorage.getItem('SUPABASE_URL') || window.DEFAULT_SUPABASE_URL;
window.SUPABASE_ANON_KEY = localStorage.getItem('SUPABASE_ANON_KEY') || window.DEFAULT_SUPABASE_ANON_KEY;

// Student sign-in server (one SSO for every school; the school PIN picks the school).
// Local development: the SSO backend from expressjs_api_erp_supabase on port 3001.
// The dev site (levelup.dev.technikh.com) uses the dev servers; every other address uses the live ones.
window.LEVELUP_SSO_URL = ['localhost', '127.0.0.1'].includes(location.hostname)
  ? 'http://localhost:3001'
  : location.hostname.endsWith('.dev.technikh.com')
    ? 'https://sso.dev.technikh.com'
    : 'https://sso.technikh.com';
// HTML Studio, which hosts the editor for HTML questions (quiz-embed.html). It only talks to LevelUp origins.
window.LEVELUP_HTMLSTUDIO_ORIGIN = ['localhost', '127.0.0.1'].includes(location.hostname)
  ? 'http://localhost:5500'
  : location.hostname.endsWith('.dev.technikh.com')
    ? 'https://htmlstudio.dev.technikh.com'
    : 'https://htmlstudio.technikh.com';
