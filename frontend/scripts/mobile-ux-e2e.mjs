import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { createFixtureStore, createApiMiddleware, createDistStaticServer } from './mobile-ux/fixtures.mjs';
import { discoverBrowserBinary, CdpSession } from './mobile-ux/cdp.mjs';
import { runContractChecks } from './mobile-ux/contracts.mjs';
import { runBrowserSuite, TARGET_VIEWPORTS } from './mobile-ux/browser-checks.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_DIR = path.resolve(HERE, '..');
const REPO_ROOT = path.resolve(FRONTEND_DIR, '..');

const VALID_MODES = new Set(['all', 'browser', 'contracts']);
const VALID_ROLES = new Set([
  'unauth',
  'superadmin',
  'admin',
  'campus_admin',
  'faculty',
  'staff',
  'maintenance',
  'technician'
]);

function printHelp() {
  console.log(`FixIT PDAS Mobile UX & Desktop Preservation E2E Runner

Usage:
  node frontend/scripts/mobile-ux-e2e.mjs [options]

Options:
  --help, -h             Show this help message and exit 0
  --mode=<mode>          Execution mode: all | browser | contracts (default: all)
  --role=<role>          Filter browser tests by role:
                         unauth, superadmin, admin, campus_admin, faculty,
                         staff, maintenance, technician
  --viewport=<WxH>       Filter browser tests by viewport:
                         ${Object.keys(TARGET_VIEWPORTS).join(', ')}
  --dist                 Serve built frontend/dist and intercept :5000/api/* via CDP
  --json                 Emit machine-readable JSON summary to stdout

Exit codes:
  0  All executed checks passed
  1  One or more assertions failed, runtime/console errors occurred, or browser binary missing
  2  Invalid CLI usage or arguments
`);
}

function parseArgs(argv) {
  const opts = {
    help: false,
    mode: 'all',
    role: null,
    viewport: null,
    dist: false,
    json: false
  };

  for (const arg of argv) {
    if (arg === '--help' || arg === '-h') {
      opts.help = true;
    } else if (arg === '--dist') {
      opts.dist = true;
    } else if (arg === '--json') {
      opts.json = true;
    } else if (arg.startsWith('--mode=')) {
      opts.mode = arg.slice('--mode='.length).trim().toLowerCase();
      if (!VALID_MODES.has(opts.mode)) {
        throw new Error(`Invalid --mode="${opts.mode}". Expected all, browser, or contracts.`);
      }
    } else if (arg.startsWith('--role=')) {
      opts.role = arg.slice('--role='.length).trim().toLowerCase();
      if (!VALID_ROLES.has(opts.role)) {
        throw new Error(`Invalid --role="${opts.role}". Expected one of: ${[...VALID_ROLES].join(', ')}`);
      }
    } else if (arg.startsWith('--viewport=')) {
      opts.viewport = arg.slice('--viewport='.length).trim().toLowerCase();
      if (!TARGET_VIEWPORTS[opts.viewport]) {
        throw new Error(`Invalid --viewport="${opts.viewport}". Expected one of: ${Object.keys(TARGET_VIEWPORTS).join(', ')}`);
      }
    } else {
      throw new Error(`Unknown option: ${arg}. Run with --help for usage.`);
    }
  }

  return opts;
}

async function startBrowserAppServer({ distMode, getStore }) {
  if (distMode) {
    return createDistStaticServer(path.join(FRONTEND_DIR, 'dist'));
  }

  const server = await createServer({
    configFile: path.join(FRONTEND_DIR, 'vite.config.js'),
    root: FRONTEND_DIR,
    cacheDir: path.join(FRONTEND_DIR, 'node_modules', '.vite-mobile-ux-e2e'),
    server: {
      host: '127.0.0.1',
      port: 0,
      strictPort: false,
      https: false,
      proxy: {}
    },
    logLevel: 'error'
  });

  server.middlewares.stack.unshift({
    route: '/api',
    handle: createApiMiddleware(getStore)
  });

  await server.listen();
  const addr = server.httpServer?.address();
  const url = addr && typeof addr === 'object'
    ? `http://127.0.0.1:${addr.port}`
    : (server.resolvedUrls?.local?.[0] || 'http://127.0.0.1:5173').replace(/\/+$/, '');

  return {
    url,
    close: () => server.close()
  };
}

function buildSummary({ contractResults, browserResults }) {
  const all = [...contractResults, ...browserResults];
  const countStatus = (list) => ({
    total: list.length,
    passed: list.filter((r) => r.status === 'pass').length,
    failed: list.filter((r) => r.status === 'fail').length
  });

  return {
    overall: countStatus(all),
    contracts: countStatus(contractResults),
    browser: countStatus(browserResults),
    tiers: {
      tier1: countStatus(browserResults.filter((r) => r.tier === 1)),
      tier2: countStatus(browserResults.filter((r) => r.tier === 2)),
      tier3: countStatus(browserResults.filter((r) => r.tier === 3)),
      tier4: countStatus(browserResults.filter((r) => r.tier === 4))
    }
  };
}

function printHumanReport({ opts, summary, contractResults, browserResults, fatalError }) {
  console.log(`\nFixIT PDAS Mobile UX E2E Report (mode=${opts.mode}${opts.dist ? ', dist' : ''})`);
  if (opts.role || opts.viewport) {
    console.log(`Filters: role=${opts.role || 'all'}, viewport=${opts.viewport || 'all'}`);
  }
  console.log('------------------------------------------------------------------------');

  if (contractResults.length > 0) {
    console.log(`Layer B (Contracts): ${summary.contracts.passed}/${summary.contracts.total} passed`);
    for (const r of contractResults) {
      const tag = r.status === 'pass' ? '  PASS' : '  FAIL';
      console.log(`${tag} [${r.id}] (${r.feature}) ${r.title}`);
      if (r.error) console.log(`       -> ${r.error}`);
    }
  }

  if (browserResults.length > 0) {
    console.log(
      `\nLayer A (Browser): ${summary.browser.passed}/${summary.browser.total} passed ` +
      `[T1: ${summary.tiers.tier1.passed}/${summary.tiers.tier1.total}, ` +
      `T2: ${summary.tiers.tier2.passed}/${summary.tiers.tier2.total}, ` +
      `T3: ${summary.tiers.tier3.passed}/${summary.tiers.tier3.total}, ` +
      `T4: ${summary.tiers.tier4.passed}/${summary.tiers.tier4.total}]`
    );
    for (const r of browserResults) {
      if (r.status === 'fail') {
        console.log(`  FAIL [${r.id}] (T${r.tier} ${r.feature}) ${r.title}`);
        console.log(`       -> ${r.error}`);
      }
    }
  }

  if (fatalError) {
    console.error(`\nFATAL: ${fatalError}`);
  }

  const ok = !fatalError && summary.overall.failed === 0 && summary.overall.total > 0;
  console.log(`\nResult: ${ok ? 'PASS' : 'FAIL'} (${summary.overall.passed}/${summary.overall.total} passed)\n`);
}

async function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`Argument error: ${err.message}`);
    process.exit(2);
  }

  if (opts.help) {
    printHelp();
    process.exit(0);
  }

  let contractResults = [];
  let browserResults = [];
  let fatalError = null;

  if (opts.mode === 'all' || opts.mode === 'contracts') {
    try {
      contractResults = await runContractChecks({
        repoRoot: REPO_ROOT,
        frontendDir: FRONTEND_DIR
      });
    } catch (err) {
      fatalError = `Contract suite error: ${err?.message || String(err)}`;
    }
  }

  if (!fatalError && (opts.mode === 'all' || opts.mode === 'browser')) {
    let currentStore = createFixtureStore();
    let webServer = null;
    let cdp = null;

    try {
      const binaryPath = discoverBrowserBinary();
      webServer = await startBrowserAppServer({
        distMode: opts.dist,
        getStore: () => currentStore
      });
      cdp = new CdpSession({
        binaryPath,
        distMode: opts.dist,
        getFixtureStore: () => currentStore
      });
      await cdp.launch();

      browserResults = await runBrowserSuite(
        {
          cdp,
          baseUrl: webServer.url,
          setStore: (nextStore) => {
            currentStore = nextStore;
          }
        },
        {
          roleFilter: opts.role,
          viewportFilter: opts.viewport
        }
      );

      if (browserResults.length === 0) {
        fatalError = 'No browser tests matched the supplied --role / --viewport filters.';
      }
    } catch (err) {
      fatalError = err?.message || String(err);
    } finally {
      if (cdp) {
        await cdp.close().catch(() => {});
      }
      if (webServer) {
        await webServer.close().catch(() => {});
      }
    }
  }

  const summary = buildSummary({ contractResults, browserResults });
  const ok = !fatalError && summary.overall.failed === 0 && summary.overall.total > 0;

  if (opts.json) {
    console.log(
      JSON.stringify(
        {
          ok,
          mode: opts.mode,
          dist: opts.dist,
          filters: { role: opts.role, viewport: opts.viewport },
          fatalError,
          summary,
          contracts: contractResults,
          browser: browserResults
        },
        null,
        2
      )
    );
  } else {
    printHumanReport({ opts, summary, contractResults, browserResults, fatalError });
  }

  process.exit(ok ? 0 : 1);
}

main();
