// Data Intelligence Lab (Kang Group @ PNU) — Single Source of Truth for Environment Configuration
// Edit ONLY this file (plus workers/*/wrangler.toml) when migrating Cloudflare accounts or domains.
(function () {
  const oauthApiOrigin = "https://dilab-oauth.pages.dev";
  const yhihApiOrigin = "https://yhih-multiplayer.core-deck.workers.dev";
  const yhihWsOrigin = yhihApiOrigin.replace(/^http/i, "ws");

  window.DILAB_CONFIG = Object.freeze({
    org: "dilab-pnu",
    repo: "dilab-pnu/dilab-pnu.github.io",
    publishBranch: "develop",
    editorsTeam: "website-editors",
    siteOrigin: "https://dilab-pnu.github.io",
    oauthApiOrigin,
    yhihApiOrigin,
    yhihWsOrigin,
    contentBaseUrl: "./content/"
  });
})();
