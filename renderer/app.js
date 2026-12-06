'use strict';

/* Точка входа P2P-клиента Nebula. */
(function (global) {
  function start() {
    if (!global.NebulaUI) {
      document.body.innerHTML = '<div style="padding:40px;color:#dde1ec;font-family:Segoe UI">Не удалось загрузить Nebula. Переустановите приложение.</div>';
      return;
    }
    global.NebulaUI.init();
  }

  global.NebulaDeepLink = function (code) {
    if (!global.NebulaUI || !global.NebulaProtocol) return;
    const normalized = global.NebulaProtocol.normalizeCode(code);
    if (!normalized) return;
    if (global.NebulaUI.state.mode === 'onboard') return;
    global.NebulaUI.openModal({ type: 'add', code: global.NebulaProtocol.formatCode(normalized) });
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})(window);
