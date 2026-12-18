// The asynchronous boundary module federation needs before the shared modules (React, Moonstone)
// are used, as in Jahia's module template: a top-level await would turn this entry itself into an
// asynchronous module.
import('./init').then(res => { // NOSONAR: see above
    res.default();
});
