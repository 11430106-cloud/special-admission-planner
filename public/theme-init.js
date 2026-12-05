// 先套主題避免閃爍
      (function () {
        try {
          var m = document.cookie.match(/(?:^|; )sap_ui_116=([^;]*)/);
          var t = m && m[1].match(/(?:^|\.)t:([a-z])/);
          var map = { l: 'light', d: 'dark', b: 'tea', y: 'lemon-tea' };
          if (t && map[t[1]]) document.documentElement.dataset.theme = map[t[1]];
        } catch (e) {}
      })();
