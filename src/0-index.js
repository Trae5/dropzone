// Real-site entry. The dev fixture is wired here only (Settings toggle or ?dev=1); the preview build never imports this file.
import { start } from './main.js';
import { DEV_FIXTURE } from './data/fixtures.dev.js';
start({ devFixture: DEV_FIXTURE });
