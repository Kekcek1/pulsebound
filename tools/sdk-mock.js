/* Local mock of the Yandex Games SDK for automated tests and offline development. */
(function (global) {
    'use strict';
    var params = new URLSearchParams(global.location.search);
    var log = [];
    var authorized = params.get('auth') !== '0';
    var stubAuth = params.get('auth') !== '0';
    var lang = params.get('lang') || (navigator.language || 'ru').split('-')[0];
    var listeners = {};
    var cloudKey = 'pb_mock_cloud_v1';
    var mockBest = Number(global.localStorage.getItem('pb_mock_best') || 0);

    function record(method, args) {
        log.push({ method: method, args: args || null, at: Date.now() });
        if (log.length > 500) log.shift();
    }

    function readCloud() {
        try {
            var raw = global.localStorage.getItem(cloudKey);
            return raw ? JSON.parse(raw) : {};
        } catch (e) {
            return {};
        }
    }

    function writeCloud(data) {
        try { global.localStorage.setItem(cloudKey, JSON.stringify(data)); } catch (e) { /* ignore */ }
    }

    var player = {
        isAuthorized: function () { return authorized; },
        getName: function () { return 'Test Pilot'; },
        getPhoto: function () { return ''; },
        getUniqueID: function () { return 'mock-user-1'; },
        getMode: function () { return authorized ? '' : 'lite'; },
        getData: function (keys) {
            record('player.getData', keys);
            var cloud = readCloud();
            if (!keys) return Promise.resolve(cloud);
            var out = {};
            for (var i = 0; i < keys.length; i++) if (cloud[keys[i]] !== undefined) out[keys[i]] = cloud[keys[i]];
            return Promise.resolve(out);
        },
        setData: function (data, flush) {
            record('player.setData', { keys: Object.keys(data || {}), flush: !!flush });
            var cloud = readCloud();
            for (var k in data) if (Object.prototype.hasOwnProperty.call(data, k)) {
                if (data[k] === null) delete cloud[k];
                else cloud[k] = data[k];
            }
            writeCloud(cloud);
            return Promise.resolve();
        },
        getStats: function () { return Promise.resolve({}); },
        setStats: function (stats) { record('player.setStats', stats); return Promise.resolve(); },
        incrementStats: function (stats) { record('player.incrementStats', stats); return Promise.resolve(stats); }
    };

    var leaderEntries = [];

    function buildLeaderboard() {
        var entries = [];
        if (mockBest > 0) {
            entries.push({
                rank: 1,
                score: mockBest,
                player: {
                    publicName: 'Test Pilot',
                    uniqueID: 'mock-user-1',
                    getAvatarSrc: function () { return ''; },
                    getAvatarSrcSet: function () { return ''; }
                }
            });
        }
        var names = ['Nova', 'Kepler', 'OrbitFox', 'Stardust', 'Vega', 'Photon', 'CometKid', 'Lyra'];
        var base = Math.max(500, mockBest - 120);
        for (var i = 0; i < names.length; i++) {
            entries.push({
                rank: i + 2,
                score: Math.max(100, base - i * 77),
                player: {
                    publicName: names[i],
                    uniqueID: 'mock-' + i,
                    getAvatarSrc: function () { return ''; },
                    getAvatarSrcSet: function () { return ''; }
                }
            });
        }
        entries.sort(function (a, b) { return b.score - a.score; });
        for (var j = 0; j < entries.length; j++) entries[j].rank = j + 1;
        leaderEntries = entries;
        return entries;
    }

    var ysdk = {
        environment: {
            app: { id: 'mock-app' },
            i18n: { lang: lang },
            payload: params.get('payload') || ''
        },
        features: {
            LoadingAPI: {
                ready: function () { record('LoadingAPI.ready'); }
            },
            GameplayAPI: {
                start: function () { record('GameplayAPI.start'); },
                stop: function () { record('GameplayAPI.stop'); }
            }
        },
        getPlayer: function (opts) {
            record('getPlayer', opts || null);
            return Promise.resolve(player);
        },
        getStorage: function () { return Promise.resolve(global.localStorage); },
        isAvailableMethod: function (name) {
            record('isAvailableMethod', name);
            return Promise.resolve(true);
        },
        auth: {
            openAuthDialog: function () {
                record('auth.openAuthDialog');
                if (params.get('authCancel') === '1') return Promise.reject(new Error('cancelled'));
                authorized = true;
                return Promise.resolve();
            }
        },
        adv: {
            showFullscreenAdv: function (opts) {
                record('adv.showFullscreenAdv');
                var callbacks = (opts && opts.callbacks) || {};
                if (params.get('ads') === '0') {
                    setTimeout(function () {
                        if (callbacks.onError) callbacks.onError(new Error('ADS_UNAVAILABLE'));
                        if (callbacks.onClose) callbacks.onClose(false);
                    }, 60);
                    return;
                }
                if (callbacks.onOpen) callbacks.onOpen();
                setTimeout(function () {
                    // Simulate the platform's pause/resume events around an ad.
                    if (listeners.game_api_pause) listeners.game_api_pause();
                    setTimeout(function () {
                        if (listeners.game_api_resume) listeners.game_api_resume();
                        if (callbacks.onClose) callbacks.onClose(true);
                    }, 80);
                }, 80);
            },
            showRewardedVideo: function (opts) {
                record('adv.showRewardedVideo');
                var callbacks = (opts && opts.callbacks) || {};
                if (params.get('ads') === '0') {
                    setTimeout(function () {
                        if (callbacks.onError) callbacks.onError(new Error('ADS_UNAVAILABLE'));
                        if (callbacks.onClose) callbacks.onClose(false);
                    }, 60);
                    return;
                }
                if (callbacks.onOpen) callbacks.onOpen();
                setTimeout(function () {
                    if (listeners.game_api_pause) listeners.game_api_pause();
                    setTimeout(function () {
                        if (callbacks.onRewarded) callbacks.onRewarded();
                        setTimeout(function () {
                            if (listeners.game_api_resume) listeners.game_api_resume();
                            if (callbacks.onClose) callbacks.onClose(true);
                        }, 80);
                    }, 120);
                }, 80);
            },
            getBannerAdvStatus: function () { return Promise.resolve({ stickyAdvIsShowing: false }); },
            showBannerAdv: function () { return Promise.resolve({ stickyAdvIsShowing: true }); },
            hideBannerAdv: function () { return Promise.resolve({ stickyAdvIsShowing: false }); }
        },
        leaderboards: {
            getDescription: function (name) {
                record('leaderboards.getDescription', name);
                return Promise.resolve({ name: name, title: { ru: 'Рекорд', en: 'Best' }, description: { sort_order: 'DESC', invert_sort_order: false, score_format: { type: 'numeric', options: { decimal_offset: 0 } } } });
            },
            getEntries: function (name, opts) {
                record('leaderboards.getEntries', { name: name, opts: opts });
                buildLeaderboard();
                var me = authorized ? leaderEntries.find(function (e) { return e.player.uniqueID === 'mock-user-1'; }) : null;
                return Promise.resolve({
                    leaderboard: { name: name },
                    ranges: [{ start: 0, size: leaderEntries.length }],
                    userRank: me ? me.rank : 0,
                    entries: leaderEntries
                });
            },
            getPlayerEntry: function (name) {
                record('leaderboards.getPlayerEntry', name);
                return Promise.resolve(leaderEntries[0] || null);
            },
            setScore: function (name, score, extra) {
                record('leaderboards.setScore', { name: name, score: score, extra: extra || '' });
                mockBest = Math.max(mockBest, Number(score) || 0);
                try { global.localStorage.setItem('pb_mock_best', String(mockBest)); } catch (e) { /* ignore */ }
                if (!authorized) return Promise.reject(new Error('UNAUTHORIZED'));
                return Promise.resolve();
            }
        },
        on: function (event, cb) {
            record('on', event);
            listeners[event] = cb;
        },
        off: function (event) {
            record('off', event);
            delete listeners[event];
        }
    };

    global.YaGames = {
        init: function () {
            record('YaGames.init');
            return new Promise(function (resolve) {
                setTimeout(function () { resolve(ysdk); }, 30);
            });
        }
    };

    global.__mockSdk = {
        log: log,
        player: player,
        ysdk: ysdk,
        pause: function () { if (listeners.game_api_pause) listeners.game_api_pause(); },
        resume: function () { if (listeners.game_api_resume) listeners.game_api_resume(); },
        setAuth: function (value) { authorized = !!value; },
        clearLog: function () { log.length = 0; },
        readCloud: readCloud,
        resetBest: function () { mockBest = 0; global.localStorage.removeItem('pb_mock_best'); }
    };
})(window);
