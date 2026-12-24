// Test pages only. Keep Engine.init() and the actual test call to loadText intact.
// Avoid fitting, painting and starting a demo for the unrelated startup word.
(() => {
    const engine = window.Engine;
    const load = engine.loadText;
    engine.loadText = function firstLoad(text) {
        this.loadText = load;
        if (text !== '회의') return load.call(this, text);
    };
})();
