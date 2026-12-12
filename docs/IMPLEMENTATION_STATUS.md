# Foundation status

Current release: **0.12.1** (browser automation preview). See [version history](../CHANGELOG.md).

The first milestone is a runnable local workspace with real integration adapters and a simulated outbound execution path.

## 0.12.1 — 13 December 2026 — Interaction polish

Added context-specific SVG gestures, tactile controls and subtle Obsidian Mint lighting. Motion follows the device reduced-motion preference. The existing logo and page layouts are unchanged.

## 0.12.0 — 12 December 2026 — Guided Docker setup

Windows search setup detects per-user, system and PATH installations, explains engine errors and can launch Docker, prepare SearXNG and test search with one confirmation. The walkthrough shows live setup stages and layer counts when available. If Docker fails to start and Windows reports missing or outdated WSL, an administrator can approve installation or update from the guide.

## 0.11.0 — 21 November 2026 — Lead Discovery

Discovery accepts named ICP filters, public index results and up to six explicit public HTML pages per search. It uses local Ollama to qualify prospects and checks roles against the published title. It links matching evidence across sources only when they identify the same person and employer. Operators save or enrich named lists in Sheets and can reload criteria for a manual rerun. Account assignment moves selected contacts into Leads with pending outreach approval. Browser invitation profiles can choose a lead list at run time.

### Lead Discovery benchmarks

- Apollo uses reusable personas, filters and saved searches. BREKTRA extracts editable criteria from saved ICPs and reloads the criteria from each named list. [Apollo prospect filters](https://knowledge.apollo.io/hc/en-us/articles/4412665755661-Use-Search-Filters-to-Find-Prospects)
- Clay checks current employment and fills fields from additional sources. BREKTRA uses the published role, exact quoted facts and confirmed identity to retain or fill supported fields. [Clay people and company discovery](https://university.clay.com/docs/finding-companies-and-people-in-clay)
- Apify and Firecrawl illustrate bounded URL jobs and structured extraction. BREKTRA limits the explicit HTTPS batch, respects robots instructions and checks extracted fields against the supplied text. [Apify input schema](https://apify.com/apify/web-scraper/input-schema) · [Firecrawl structured output](https://www.firecrawl.dev/blog/mastering-firecrawl-scrape-endpoint)
- PhantomBuster and Octoparse illustrate reusable lead tables and scheduled extraction. The first BREKTRA workflow saves findings to Sheets and supports manual reruns. Recurring collection and additional source adapters need separate validation. [PhantomBuster lead tables](https://support.phantombuster.com/hc/en-us/articles/12572051553810-How-the-LinkedIn-Leads-Page-Works-in-PhantomBuster) · [Octoparse task scheduling](https://helpcenter.octoparse.com/en/articles/6470927-lesson-7-wrap-up-build-your-first-scraping-task)

Use `pnpm verify:discovery:live` after Windows packaging. It provisions an isolated fixture owner, uses real Ollama, checks two public leadership websites and verifies discovery leaves the outreach ledger unchanged. Storage tests cover Sheets serialization, duplicate suppression and assignment using a Sheets API test double.

## 0.10.0 — 21 November 2026 — Browser workspace and campaign profiles

The sidebar page shows Lead campaigns and dedicated browser invitation profiles, eligible lead counts, and run blockers. Starting a browser batch does not activate a campaign's background queue. The existing approval, ownership, schedule, budget and outcome checks still apply to each batch.

The Campaigns page supports reusable ideal customer profiles and mode-specific fields. Campaigns retain their copied audience and pitch details independently of later profile edits. Live LinkedIn verification remains pending.

## 0.9.1 — 12 November 2026 — Illustrated update guide

`UPDATE GUIDE.html` ships beside the Windows launchers. The guide includes written steps and inline SVG illustrations for extracting the ZIP, running the updater, locating an older installation, and signing in.

## 0.9.0 — 12 November 2026 — Portable updates and account continuity

The Windows updater checks the existing encrypted store and configured control spreadsheet before replacing bundled files. The configured directory stays in place, and the previous application files are available for recovery. Fresh extracts can discover the registered installation on the same Windows profile. The login form supports password visibility and distinguishes a workspace connection failure from rejected credentials. Browser walkthrough state is imported per account into encrypted storage.

## 0.8.1 — 10 November 2026 — LinkedIn Settings polish

LinkedIn Accounts and Browser Automation share the workspace Settings card layout, theme colors and responsive spacing. Account readiness, execution mode, and run status are grouped by task. Motion follows the browser's reduced-motion preference.

## 0.8.0 — 10 November 2026 — Windows browser automation preview

The host-local preview runs connection invitations without notes in a dedicated Chrome or Edge profile. It includes approval and automatic modes, a run confirmation preference, bounded batches, and Sheets-backed intent and outcomes. Chromium fixtures cover exact profiles, invitation confirmation, duplicates at the page and provider warnings. LinkedIn production behavior remains unverified.

## 1.8.0 — 10 November 2026 — Linked Helper coverage review

Leads can now be tagged and filtered by tag or supplied email availability. Operators can download the current lead or activity results and use an existing campaign's settings to create a draft. CSV exports quote fields and neutralize spreadsheet formula prefixes. The [coverage register](#linked-helper-coverage-register) tracks the comparison by action and lead source.

## Linked Helper coverage register

Reviewed 10 November 2026 against the [feature catalog](https://www.linkedhelper.com/features), [lead sources](https://www.linkedhelper.com/ai-info#7-linked-helper-compared-with-other-tools), [plug-in store](https://support.linkedhelper.com/hc/en-us/articles/360016844320-Plug-in-store) and [recent changes](https://support.linkedhelper.com/hc/en-us/articles/10334078797970-Recently-added-features).

**Native** means BREKTRA implements the stated scope. **Assisted** means an operator performs the LinkedIn step. **Unavailable** means the capability has no production implementation. Tests refer to repository fixtures. LinkedIn provider verification applies to each operation independently. See the [LinkedIn policy](https://www.linkedin.com/help/linkedin/answer/a1341387/prohibition-of-scraping-software?intendedLocale=en&lang=en-us) and [API access requirements](https://learn.microsoft.com/en-us/linkedin/shared/authentication/getting-access).

### CRM, workflows and controls

| Capability | Coverage and access | Evidence and gap |
| --- | --- | --- |
| Contact CRM | Native, authenticated workspace and Sheets for persistence | Sheets and workflow fixtures. One active company. |
| Lead tags | Native, operator edits and workspace members filter | API validation and clearing tests. Automatic tagging by action is unavailable. |
| Email search and availability | Native, workspace Leads | Searches supplied addresses. Phone search is unavailable. |
| Lead CSV export | Native, operator and filtered Leads | CSV encoding regression. Exports stored fields. |
| Activity CSV export | Native, operator and filtered Activity | CSV encoding regression. Includes a simulation flag. Aggregate campaign statistics export is unavailable. |
| Custom CRM fields | Unavailable | Requires persisted field definitions and mappings. |
| List merging and intersection | Unavailable | Import deduplication and lead opt-outs exist. |
| Exclusion lists | Native, lead-level opt-out | Workflow fixtures. Separate campaign lists are unavailable. |
| Organization CRM | Unavailable | Leads store supplied company names. |
| Email finder | Unavailable | Supplied emails and public evidence are supported. No personal mailbox verification or vendor dataset. |
| Data enrichment | Native, operator and public HTTPS company URL | Company evidence and MX tests. People enrichment and freshness controls are unavailable. |
| AI personalized outreach | Native, Ollama or labeled demo | Review workflow tests. Drafts require approval. |
| AI ICP detection | Native for public evidence and draft fit, configured search or Ollama as applicable | Agent and prospect-search fixtures. Automatic qualification routing is unavailable. |
| AI post comments | Unavailable | Requires post evidence and a reviewed comment workflow. |
| AI reply assistance | Unavailable | Inbox supports manually written replies with exact-message review. |
| AI rewriting and translation | Unavailable as a dedicated workflow | Campaign context and pitch prompts are editable. |
| Template variables | Native for existing outreach variables | Outreach tests. Custom and conditional variables are unavailable. |
| Personalized image attachments | Unavailable | Requires a reviewed attachment workflow. |
| Filter by prior message content | Unavailable | Supported follow-up work stops on a detected reply. |
| Ignore generic replies | Unavailable | Supported sequences stop on replies. |
| Multi-campaign scheduling | Native, operator | Workflow fixtures for schedules and account limits. Live LinkedIn execution is gated. |
| Campaign information | Native, authenticated campaign view | Campaign description and settings are stored. |
| Copy campaign settings | Native, operator and valid source/account pair | Editable prefilled form uses the existing draft creation API. |
| Clone sequence workflow | Unavailable | Settings copies cover the campaign form. |
| Drip sequences | Native for Gmail and reviewed LinkedIn task steps | Outreach fixtures. Live Gmail pilot pending. |
| Per-step delays | Native for sequence waits | Outreach fixtures. No browser action timing controls. |
| Postpone individual action start | Unavailable | Campaign-level start and sequence waits exist. |
| Working hours per action | Unavailable | Campaign working hours and daily budgets exist. |
| Conditional campaign moves | Unavailable | Requires branching, queue transfer and review rules. |
| Reply checks and stop | Native for supported Gmail sync | Outreach fixtures. LinkedIn reply sync is unavailable. |
| Unified LinkedIn inbox | Unavailable | The existing inbox supports Gmail and team assignment. |
| Direct CRM integrations | Unavailable | Sheets is the native CRM store. HubSpot, Salesforce, Pipedrive, Zoho, ActiveCampaign, Close, Streak, Capsule and HighLevel have no connector. |
| External email sequencers | Unavailable | Reviewed Gmail transport exists. Instantly, Snov.io and Apollo have no connector. |
| Incoming webhook | Unavailable | Requires signed intake and reviewed persistence. |
| Lead or reply webhook | Unavailable | Requires signed delivery and a retry ledger. |
| Organization webhook | Unavailable | Requires an organization model and a signed connector. |
| Shared storage | Native, authorized Sheets and one active server | Local and hosted package verification. Live hosted pilot pending. |
| Delegation across client workspaces | Unavailable | Team roles and single-company ownership exist. Multi-company isolation gates activation. |
| Multiple account records | Native, owner-bound LinkedIn identity when configured | OAuth fixtures. Live account pilot pending. |
| Browser proxies and fingerprints | Unavailable | No production LinkedIn browser runner. |
| White-label name and logo | Unavailable | BREKTRA has its own brand and appearance settings. |
| Licensing and enrichment credits | Unavailable | Linked Helper service features. |

### LinkedIn actions

Assisted actions require an eligible LinkedIn account and a matching lead or approved draft. Unavailable actions require per-operation authorization and a live pilot before dispatch.

| Action | Coverage | Evidence and gap |
| --- | --- | --- |
| Identity connection | Native | OAuth fixtures. Live account pilot pending. |
| Send connection invitation | Assisted or Windows browser preview | Chromium fixtures cover invitations without notes. Live browser pilot and Invitations API access are pending. |
| Accept incoming invitation | Unavailable | No verified invitation access. |
| Withdraw sent invitation | Unavailable | No verified invitation access or aged invitation queue. |
| Check acceptance or first-degree status | Assisted | Leads allows relationship updates. Provider reconciliation pending. |
| Message a first-degree connection | Assisted | Approved copy and open fixtures. Messages API access and affirmative-send pilot pending. |
| InMail | Unavailable | No verified send capability. |
| Message group members | Unavailable | No verified send capability. |
| Message event attendees | Unavailable | No verified send capability. |
| Follow or unfollow | Unavailable | No verified social capability. |
| Like posts or articles | Unavailable | No verified social capability. |
| Comment on posts or articles | Unavailable | No verified social capability. |
| Boost posts by tagging people | Unavailable | No verified social capability. |
| Endorse skills | Unavailable | No verified social capability. |
| Remove connections | Unavailable | No verified network management capability. |
| Invite to an event | Unavailable | No verified event capability. |
| Invite to a group | Unavailable | No verified group capability. |
| Invite to follow a company page | Unavailable | No verified page invitation capability. |
| Extract profile fields | Assisted for supplied facts | Reviewed profile intake. No automatic collection. |
| Extract company or school fields | Unavailable as a LinkedIn action | Public company-page checks exist separately. |
| Extract employees | Unavailable | No approved source. |
| Extract message history | Unavailable | No approved history source. |
| Switch LinkedIn products mid-workflow | Unavailable | No browser workflow execution. |

### Intake sources

Assisted LinkedIn intake accepts operator-supplied public profile URLs and facts. Each LinkedIn list requires approved access for unattended collection. Native CSV and Sheets intake require a configured Sheets workspace.

| Source | Coverage | Evidence and gap |
| --- | --- | --- |
| LinkedIn people search | Assisted | Opens search in browser. Operator stages profiles. |
| First-degree connections | Assisted | Individual profiles. No bulk feed. |
| School alumni | Assisted | Individual profiles. No alumni adapter. |
| Company employees | Assisted | Individual profiles. No employee adapter. |
| Event participants | Assisted | Individual profiles. No participant adapter. |
| Group members | Assisted | Individual profiles. No group adapter. |
| Profile viewers | Assisted | Individual profiles where visible. No viewer adapter. |
| Pending sent invitations | Assisted | Individual profiles. No invitation feed. |
| Organization search | Unavailable | No organization intake. |
| Post reactions | Assisted | Individual profiles. No reactions feed. |
| Post commenters | Assisted | Individual profiles. No comments feed. |
| Company-page followers | Assisted | Individual profiles where visible. No follower feed. |
| Personal followers | Assisted | Individual profiles where visible. No follower feed. |
| Following list | Assisted | Individual profiles. No following feed. |
| Sales Navigator people search | Assisted | Opens Sales Navigator. Operator stages the public profile URL. |
| Sales Navigator organization search | Unavailable | No organization intake. |
| Sales Navigator saved searches | Assisted | Individual public profiles. No recurring search feed. |
| Sales Navigator lead lists | Assisted | Individual public profiles. No list sync. |
| Sales Navigator account lists | Unavailable | No account-list adapter. |
| Recruiter people search | Assisted | Individual public profiles. No Recruiter adapter. |
| Recruiter projects | Assisted | Individual public profiles. No project sync. |
| Individual profile page | Assisted | Manual profile intake and review. |
| Saved page or raw LinkedIn ID extraction | Unavailable | Intake accepts mapped CSV or supplied profile URLs. |
| CSV file | Native | CSV intake fixtures. Live Sheets pilot pending. |
| Incoming webhook | Unavailable | No inbound connector. |
| LinkedIn Lead Gen Form | Unavailable | Lead Sync access and pilot pending. |
| Google Sheets tab | Native | Workflow and Sheets tests. |
| Public search index | Native, configured search and Ollama | Prospect-search fixtures. No LinkedIn session dependency. |

## 1.7.0 — 9 November 2026 — First intake milestone

The 1.6.2 baseline passed 125 tests. This milestone adds mapped CSV intake to **Leads → Find prospects**. Operators can preview and select up to 25 records per file, with a 32 KB UTF-8 limit. Preview shows the campaign, account and control-workspace source. It classifies duplicate, opted-out, conflicting and invalid records. CSV leads save to a filename-labeled source with pending outreach approval and a batch fingerprint, record number and import timestamp. Commit rechecks the account and current lead identities in the serialized Sheets write.

| Intake action | Access | Delivery state | Evidence and gap |
| --- | --- | --- | --- |
| Map, preview and save CSV prospects | Workspace operator, healthy Sheets and an eligible campaign account | Native, reviewed | CSV parser and API regression tests cover malformed records, role and account checks, aliases, opt-outs, selection, concurrent replay and record serialization. Dedicated live Sheets pilot pending. |
| Import source Sheets tab | Workspace operator and configured Sheets access | Native | Existing workflow and Sheets persistence regression tests. Source tab remains read-only. |
| Stage public index candidates | Workspace operator, configured search and Ollama | Native, reviewed | Existing search and API fixtures. Provider quality requires a live pilot. |
| Stage LinkedIn profiles from an operator's browser | Workspace operator with eligible campaign account | Operator-assisted | Existing reviewed import tests. Browser activity stays with the operator. |
| Approved LinkedIn feeds and unattended LinkedIn actions | Per-operation provider approval and pilot | Unavailable | Identity connection has fixture coverage. Feed and outreach actions require independent verification. |

## 1.6.2 — 9 November 2026 — Versioned sales system plan

Consolidated the three active implementation roadmaps into the [versioned sales system plan](BREKTRA_IMPLEMENTATION_PLAN_v1.6.2.md). This documentation release records the shared lead intake design and LinkedIn capability gates.

## 1.6.1 — 9 November 2026 — Build version in footer

The workspace footer displays the build version from package metadata. The configured Windows installation was running 1.3.0, which predates the Public Web Search setting. Upgrading the installation makes the existing walkthrough available to owners and admins on the host.

## 1.6.0 — 9 November 2026 — Public Web Search walkthrough

The host-only walkthrough verifies a private SearXNG JSON search, guides Ollama and model preparation, and applies the tested connection immediately. The Windows Docker Desktop path creates or reuses a loopback-only container with JSON enabled. Installing Docker Desktop or Ollama when absent uses the providers’ official installers.

## 1.5.0 — 9 November 2026 — Key-free prospect search

The AI Agent and Leads share the public prospect search and reviewed Sheets import. Set `BREKTRA_SEARXNG_URL` to use a private SearXNG instance with JSON search enabled. Optional public Threads and LinkedIn results come from the search provider. Buying-signal checks require a source excerpt and still need operator review for freshness. Automated validation uses simulated search and Ollama responses.

## 1.4.0 — 9 November 2026 — Public Web Search switch

On the host PC, owners and admins can use **Settings → Public Web Search** to save the search flag and apply it by restarting BREKTRA. Search remains available by default for installations with a Brave Search API key. Turning the switch off preserves the key and blocks the search endpoint after restart.

## 1.3.0 — 9 November 2026 — Password recovery and animated logos

Sign-in and registration link to account recovery. Active users can reset their password with an administrator-issued code or with email when an owner has selected a connected Gmail sender in a Sheets-backed workspace. Codes expire after 15 minutes. A successful reset invalidates other codes for that account and revokes its sessions. Reset conversations stay out of Gmail outreach sync. Lost owner access without email recovery uses the existing server operator procedure.

The shared logo animates on sign-in, recovery, loading, the sidebar and the footer. It preserves the sidebar's dashboard link and respects the browser's reduced-motion preference.

Validation: 124 automated tests passed. Recovery checks cover administrator permissions, expiration, concurrent redemption, session revocation, sign-in with the replacement password, and mocked Gmail delivery and inbox exclusion. Live Gmail delivery was outside this validation.

## 1.2.1 — 9 November 2026 — Windows launcher shutdown

The project launchers prefer the configured sibling installation and use the project release folder as a fallback. Portable Start and Stop share an installation lock. Stop identifies the server by its bundled executable and launch arguments and waits for it to exit. Fresh-package checks cover missing and corrupt instance metadata, restart on port 4310, and stopping from a second installation with copied metadata.

## 1.2.0 — 9 November 2026 — AI Agent Settings toggle

On the host PC, owners and admins can use **Settings → BREKTRA AI Agent** to save `BREKTRA_AGENT=1` or `BREKTRA_AGENT=0` to the installation's private `.env`. The Settings notice remains visible while a restart is pending. The active setting changes after **STOP BREKTRA**, then **START BREKTRA**. Hosted deployments and launch-environment overrides are operator-managed.

## 1.1.1 — 9 November 2026 — Browser icon

The shared app page uses the BREKTRA logo for browser favicons and Apple touch shortcuts. Both release packages include and verify the public icon asset.

## 1.1.0 — 9 November 2026 — Public prospect discovery

**Leads → Find prospects → Public web search** is available to workspace operators. Brave Search returns public index excerpts from the web and, when selected, public LinkedIn profiles. The server sends the excerpts to the configured local Ollama model and checks that returned evidence quotes and identity fields appear in the cited results. The UI shows matches, conflicts, and unknowns with the date of the search. The search worker uses the index API and never fetches the indexed URLs.

Operators can stage a candidate with a profile URL or sourced business email and review the selected fields before importing to the `Public prospect search` source in the control spreadsheet. Duplicate and opted-out identities are skipped. Imported leads require separate outreach approval. This feature runs independently of the AI Agent preview and the LinkedIn integration. The original manual LinkedIn workflow is still available in the same dialog.

Server configuration requires `BREKTRA_BRAVE_SEARCH_KEY` and a local Ollama model. Automated qualification tests use simulated Brave and Ollama responses. Live Brave credentials are needed to validate result quality and coverage against the real index. See [local setup](LOCAL_SETUP.md#public-prospect-search).

## 1.0.2 — 8 November 2026 — Repeat Sheets imports

Repeating a Sheets import with only duplicate prospects now reports the skipped rows as a successful result. Mixed imports continue to add new prospects and show duplicate and invalid row counts.

## 1.0.1 — 8 November 2026 — Regional LinkedIn profile imports

Sheets import accepts regional LinkedIn profile URLs and optional language suffixes. BREKTRA stores the canonical profile URL so regional and standard links share the same duplicate check. The import result shows imported, duplicate, and invalid row counts.

## 1.0.0 — 8 November 2026 — AI Agent workspace preview

The AI Agent runs in a keyboard-accessible drawer without changing the workspace navigation or CRM table layout. Its buttons have rotating blue, purple and orange neon borders on hover, a brief press halo and a reduced-motion mode. Closing the drawer leaves research running. The run is scoped to the initiating operator and original campaign. Sheets stores run history in a separate `AgentRuns` control tab, and demo history stays in memory.

The preview qualifies up to two explicitly approved public company pages per run using the configured local Ollama model. The runner uses bounded concurrency and time, requires verbatim supporting evidence for a fit score, and records its source and observation date. It offers a manual browser link for LinkedIn. Approval B previews and commits selected new lead records through the control workspace. Existing matches are held for review in Leads, and new leads require separate outreach approval. Approval C records the exact draft and supports manual copy. Its separately authorized Gmail connector only accesses draft operations. It records an intent before create and holds uncertain results for reconciliation. Users send from Gmail.

On the host or single hosted workspace server, set `BREKTRA_AGENT=1` in the installation's private environment and restart. The entry appears for owners, admins and operators. `BREKTRA_AGENT_CRM=1` enables reviewed CRM creates only in a Sheets workspace. `BREKTRA_AGENT_GMAIL=1` independently enables draft saving in a Sheets workspace. Gmail draft authorization uses the configured Google OAuth client and a separate registered callback at `/api/agent/gmail/callback` on the configured origin. The user authorizes an existing workspace mailbox from that origin. Keep both write gates off until dedicated accounts and the required Google restricted-scope review are ready. Set `BREKTRA_AGENT_STOP=1` and restart to override workspace enablement while retaining run history.

Preview boundaries include operator-supplied URLs, local inference, new CRM records, and service-based draft templates with human editing. Open-ended discovery, updates to existing CRM records, a hosted cloud model, labeled quality evaluation, the reference hardware benchmark, and real Sheets/Gmail authorization and pilot approval remain rollout work.

Validation used automated API and persistence tests, clean Windows and hosted archive checks, and desktop and mobile Chromium review. Sheets lost-response and Gmail ambiguous-create scenarios used test doubles. Browser checks compared the flag-off dashboard against 0.13.1 and exercised drawer focus, run submission and reopening, hover, press and reduced motion.

## 0.13.1 — 5 November 2026 — LinkedIn partner access guidance

LinkedIn Settings and the connection walkthrough explain how to pursue Invitations and Messages API approval, confirm reply access, and verify the approved integration. Live outreach remains gated on provider access and integration validation.

## 0.13.0 — 5 November 2026 — Assisted prospect search

Leads can open a LinkedIn people search using editable campaign ICP keywords. Operators can stage selected profiles and import them into a separate Google Sheets CRM source for review. LinkedIn Settings includes optional Lead Sync access instructions. Automated Lead Sync ingestion is a future integration.

## 0.12.5 — 5 November 2026 — LinkedIn identity callback

Accept the issuer in LinkedIn’s OpenID discovery document and use the authorization code flow with one-time browser-bound state. Identity tokens still require LinkedIn’s signature, the configured audience, valid timestamps and matching UserInfo.

## 0.12.4 — 5 November 2026 — LinkedIn authorization from LAN Settings

Portable Settings directs users to the host PC for LinkedIn connection and reconnection. The API refuses to start authorization from an address that cannot receive the callback cookie. Connected accounts remain usable from the LAN workspace.

## 0.12.3 — 1 November 2026 — Preserve administrator access on Sheets activation

Connecting an existing Sheets team now refuses an incompatible administrator identity before saving configuration or replacing the signed-in workspace. Matching emails do not transfer access. Regression coverage checks rejected activation, retained login/session, compatible activation and restart. Existing Sheets membership and private credentials remain authoritative.

## 0.12.2 — 1 November 2026 — Joint application purpose

The About document now identifies BREKTRA as a joint application by Out Game Breakpoint and Terra Labs, with intended scope covering Out Game Breakpoint's game-development workflows and Terra Labs' logistics workflows through LinkedIn and websites. This records product purpose without claiming those workflows are already implemented.

## 0.12.1 — 31 October 2026 — LinkedIn setup shortcuts

LinkedIn tutorial and administrator setup now show button links for the developer portal, Products and Auth beside their tasks and callback/credential fields. Links open a separate tab and explain selecting the team app and named tab. Existing manual confirmations, private credential handling and authorization remain unchanged.

Validation: production build and all 116 automated tests passed. Fresh Windows portable verification passed startup, health/workspace/frontend, repeat-start reuse, shutdown, LAN/auth protections and the 32-file allowlist. Hosted archive verification passed startup, frontend, document/version consistency and the 20-file allowlist. No real LinkedIn authorization or external app configuration performed.

## 0.12.0 — 31 October 2026 — Windows setup wizard

The Windows portable release now includes **Setup_BREKTRA.exe** beside the launchers. Its native Obsidian Mint wizard has animated steps, keyboard navigation and Windows reduced-motion support. It checks Windows 10 22H2+/x64, writable extraction, included Node 24 runtime, essential files and user-drive space. It downloads the official Ollama installer only when needed, requires a valid Ollama publisher signature before running it, installs for the current user, starts the local service and downloads/verifies a supported Qwen model. Downloads have progress, cancellation and deliberate retry; installation itself must finish before closing. Reopening setup reuses installed software/models and this installation's accounts/configuration.

The wizard starts BREKTRA without opening a browser for host-local owner registration/admin login, saves the selected model through the existing authenticated setup API, and offers Google Cloud/Sheets links for the user's required authorization actions. It reads the chosen service-account key locally, shows/copies only the email, checks spreadsheet access without writes, then asks for confirmation before preparing control tabs and saving the encrypted connection. Existing Sheets workspaces are preserved. Explicitly deferring Sheets opens demo data and is labeled in the readiness review. Final checks precede opening the app's Settings in the default browser; the browser still requires sign-in. Closing unfinished setup stops only a server it started. Existing START/STOP launchers remain available.

Setup never imports cookies, bypasses provider consent, enables sending, changes firewall settings automatically or bundles private setup data. LinkedIn/Gmail authorization and external approvals remain explicit Settings tasks. Ollama is separately installed software; local hardware determines inference performance. Real Google account/key sharing and a fresh Ollama installation/model download require external service testing; automated verification must be reported separately.

Validation for 0.12.0: production build and all 116 existing automated tests passed. A fresh Windows extraction passed the full portable verifier (32 allowlisted files), including fixed-port startup, authentication, frontend/document/version checks, LAN protections, competing-port refusal, repeat startup, shutdown and encrypted account persistence. The hosted archive verifier passed (20 allowlisted files). The separate setup worker verifier exercised real asynchronous Windows PowerShell runspaces, native packaged startup, owner registration/admin login, encrypted model selection across restart, mock Ollama pull/reuse/failure/cancellation/retry, invalid-key rejection and stale connection rejection. Windows 11 build 26300 passes preflight using CurrentBuildNumber rather than the compatibility-shimmed .NET OSVersion. The actual setup EXE opens the native Obsidian Mint interface; the host scopes script execution to its own runspace without changing Windows policy. Actual Ollama responds with qwen3:4b installed on this machine. A new external Ollama install/model download and real Google authorization/Sheets activation were not performed; successful download paths use a disposable local service. No new provider authorization or outbound sending is claimed.
## 0.11.1 — 31 October 2026 — fixed address and LAN invitations

The portable launcher keeps default port 4310 (or the explicitly configured PORT), reuses its own instance and refuses conflicts with another installation or application. It no longer shifts to another port/workspace. Stop older servers before a fresh user-facing launch; leave all servers stopped when requested. Existing installation data remains private and is preserved.

Host-created team invitations use detected private LAN addresses automatically. LAN creators keep their current interface; PCs with multiple interfaces offer alternative addresses. LAN mode with no interface fails before creating an unusable invitation. PC-only links explain their local scope; hosted links retain the configured HTTPS origin. Settings explains stable-port bookmarks and router IP reservations. The firewall helper targets the configured single port. No firewall settings are changed automatically.

Validation: production build and all 116 automated tests passed. Fresh Windows extraction verified fixed default port 4310, repeat-launch reuse, refusal of a competing installation and an unrelated occupied port, host-created LAN invitation URLs, invitation acceptance/username login through a LAN address, authentication and host-only setup restrictions, document/frontend/version checks, stop/restart and private-file allowlists. Server bundle verification also passed. LAN endpoint checks ran on the host through its private interface addresses; no separate physical phone/computer or router IP reservation was tested. The launcher prints private LAN addresses before sign-in. The older configured installation is updated without changing private runtime/settings; final delivery leaves BREKTRA servers stopped.

## 0.11.0 — 31 October 2026 — username sign-in

Registration and invitation acceptance offer unique usernames (3–30 letters/numbers/dots/underscores/hyphens, starting with a letter/number). Sign in with username or email, ignoring case and surrounding whitespace. Existing email-only accounts remain compatible and can choose/change a username in Team using their current password. Team search, directory, profiles and authenticated identity include usernames. Names remain separate from login identifiers. Pending/disabled/deleted accounts cannot sign in; reserved usernames cannot be reused by another member. Email and username share the per-account attempt limit. Usernames persist in Sheets team records or encrypted local authentication infrastructure.

Keep the configured installation's `.runtime` on upgrade. A fresh extraction is a separate installation; identities already cleared by older releases cannot be reconstructed. Login failures provide recovery guidance without revealing account existence. No personal account or credentials are included in the shareable artifacts.

Validation: production build and all 115 automated tests passed. Tests cover case/whitespace normalization, invalid and duplicate usernames, approval/deletion restrictions, password-confirmed changes, email compatibility, shared login-attempt limits, invitation selection, encrypted restart persistence and mock Sheets username roundtrips. Browser review verified registration, username sign-in, Team username search/profile and editing controls. Fresh Windows/server package checks passed version/frontend/document consistency and private-file allowlists; Windows also passed LAN restrictions, repeat launch, stop/restart, session revocation and username login after restart. The configured local test account was recreated only in the installation and verified after a launcher restart; no private account is bundled. Real Google Sheets/provider operation was not tested.

## 0.10.1 — 31 October 2026

Light appearance now shares Obsidian Mint’s mint actions, tinted surfaces, blue secondary accents, active navigation, gradients and semantic status/focus treatments. Daylight text colors preserve readable contrast; palette swatches follow the selected lighting.

Validation: production build and all 113 automated tests passed. Browser review verified the light dashboard, light/dark Personalization controls and light persistence after reload without desktop page overflow. Fresh Windows/server extraction checks passed release/API/frontend/document consistency and private-file allowlists; Windows additionally passed launcher reuse, shutdown, registration persistence and session revocation. No external integration changes.

## 0.10.0 — remembered registrations and access appearance

Local account identities, roles, approval/deletion state and invitation metadata now persist alongside password hashes in encrypted authentication infrastructure. Sessions still expire on restart. Sheets remains authoritative for connected teams; demo CRM and messages remain temporary. Existing registrations already lost by older demo restarts cannot be recovered from password hashes alone. Keep the installation's private `.runtime` folder when upgrading; a fresh extraction is a separate installation.

Access screens default to sign-in when registered identities exist, provide a sliding Sign in/Register selector and animated form entrance with reduced-motion support, and expose a browser-saved Light/Obsidian Mint switch before login.

Validation: production build and all 113 automated tests pass. New tests use a fresh encrypted private-store instance on each restart to verify stable identities, pending approval, approved roles, invitations, deletion, session revocation, duplicate rejection, failed-write rollback, corrupt-storage refusal and Sheets precedence. Browser review covered light/dark access screens at a narrow mobile viewport and 1280x900 desktop, selector/form changes, theme persistence after reload, default sign-in after registration and successful test-account login. Windows/server packages are rebuilt and checked from fresh extractions; Windows verification additionally checks registration persistence and expired sessions after a real launcher stop/start. No external provider verification is implied.

## 0.9.1 — Team design and icon feedback

Team now uses a searchable/filterable directory, selected-member profile, access disclosure, structured invitation form and role choices, copyable invitation link, conversation composer and account-security disclosure. Removed the duplicate heading and repeated per-row admin controls. Theme tokens cover light/dark surfaces, borders and status colors; layouts adapt to mobile. Shared purpose-based SVG click feedback covers enabled interface controls without changing their actions, suppresses effects under reduced motion and leaves progress spinners alone. No backend/permission changes or notification sound were added.

Validation: production build and all 111 automated tests pass. A disposable demo workspace was visually reviewed in light/dark themes at desktop and 390×844 phone dimensions. Directory pending filtering, selected profiles/access disclosure, invitation role choices, one-message submission/composer clearing, phone conversation navigation and bell review navigation were exercised without browser console errors. Reduced-motion suppression/cancellation was reviewed in the shared handler. Fresh Windows/server release extraction checks cover startup, authenticated API/frontend, LAN restrictions, repeat-start reuse, shutdown, versions/documents and private-file allowlists. No live-provider verification is implied by this interface refinement.

## 0.9.0 — authenticated LAN and Team

Implemented default authentication, host-only first owner registration, admin-approved teammate registration, role-aware UI and existing API permission enforcement, sidebar Team, profiles, private messaging, invitations, membership controls and session revocation. Member deletion retains historical references and removes access/credentials. Sheets adds TeamMessages; demo team records remain ephemeral. Empty real workspace setup carries current member identities only. Real Sheets writes, real mobile browser use and externally hosted HTTPS deployment require separate live validation.

Validation: production build and 111 automated tests passed, including registration approval, role enforcement, participant-only message visibility, deletion/session revocation and mock Sheets recovery of messages and identities. Fresh Windows verification passed required login on host/LAN, first-owner registration, frontend/assets, setup restrictions, same-origin enforcement, document/version checks, repeat-start reuse, shutdown and restart/session reset; the ZIP contains 28 allowlisted files. Server bundle verification covers clean extraction/startup and hosted prerequisites. Computer Use ended its visual check because it could not confidently determine the browser URL; visual and real mobile verification are not claimed.

## 31 October 2026 - release 0.8.0: trusted LAN browser access

- User requested LAN-wide device access. Portable startup enables attached private IPv4 subnet access; Settings lists current URLs. One host retains the runner, Sheets writer and server-local Ollama. PC-only opt-out is BREKTRA_LAN=0.
- LAN browsers share the current authentication mode (direct full access in default portable mode). Strict actual-interface Host, same-origin and socket-peer subnet checks remain enforced. Local credential/AI setup is host-PC-only. Hosted HTTPS authentication remains separate; portable OAuth callbacks still require the host PC browser.
- ALLOW LAN ACCESS requests Windows administrator elevation to create an executable/port-scoped LocalSubnet firewall rule, including WiFi using a Public profile. No Internet exposure or router configuration is added.
- Validation: production build and all 109 automated tests passed, including subnet/peer rejection. Fresh Windows/server extractions passed release/version, frontend/API, document and private-file allowlists (28/20 files); Windows additionally passed LAN health/workspace/frontend, blocked remote setup and foreign origins, same-origin mutation, repeat-start reuse, shutdown, ownership reacquisition, demo reset and PC-only opt-out. Installed D:/BREKTRA-app/BREKTRA was updated with its encrypted setup file unchanged; Sheets remains connected. Browser inspection via the WiFi URL confirmed direct dashboard access and the Settings LAN section. Windows Firewall rule was verified enabled for the installed executable, TCP 4310-4320 and LocalSubnet peers. Host WiFi address during validation: http://192.168.100.166:4310. Real mobile browser and router device-isolation behavior require a device on the network; no such check is implied by a host-side HTTP test.

## 31 October 2026 - release 0.7.0: Obsidian Mint personalization

- User selected Obsidian Mint from four SVG design studies. Settings → Personalization exposes light, dark and device appearance to every role; preferences remain browser-local infrastructure, with storage-failure feedback.
- Shared semantic CSS colors cover all existing screens, dialogs, onboarding, forms, charts and access/loading states; light appearance retains previous colors.
- Navigation shows saved company identity, authenticated initials/name/role or an honest local session, review/inbox/campaign counts, server state and current Sheets/Ollama/LinkedIn identity status. Profile, company and health controls open Settings; review actions open the existing queue. Company switching, global search and the planned notification system are not added.
- Validation: production build and all 108 automated tests passed. Browser checks confirmed saved dark appearance after reload and in a new tab, live cross-tab switching, light and device selection, keyboard radio navigation, review navigation, dashboard/table/dialog colors and a 390px mobile drawer/settings layout without page overflow. Fresh Windows/server packages passed startup, API/version/frontend/document and private-file allowlists (26/20 files); Windows additionally passed repeat-start reuse, shutdown, ownership reacquisition and demo reset. No external integration changes are included.

## 31 October 2026 - release 0.6.0: optional animated LinkedIn walkthrough

- Settings offers Start walkthrough / Skip for now before a tutorial opens. Users can resume the saved step; return from authorization resumes only an explicitly started guide.
- One task per step with illustrative animation, progress, Back/Continue, confirmations for portal work, callback copying, masked administrator credential entry, inline errors and pending-access guidance. Teammates reuse the configured application.
- Progress stores only status, step and route in browser-local per-user/company infrastructure. Credentials and tutorial choices never enter Sheets or release artifacts. Keyboard focus/Escape and reduced motion are supported. Completion checks the current saved account record rather than a URL success flag.
- No developer app was created, product access requested or real LinkedIn authorization performed. Portal layout and approval are external; visual walkthrough validation uses isolated local fixtures.
- Validation: production build and all 108 automated tests passed. Isolated browser fixtures verified initial opt-in, Skip persistence, exact-step resume, administrator setup confirmations, callback copying, masked/cleared credentials, save errors, simulated authorization return, account-backed completion, teammate and waiting-for-admin paths, viewer exclusion, Escape/pause, focus containment and narrow-screen layout. Reduced-motion CSS was confirmed present in the browser. These are UI simulations, not real LinkedIn service validation.
- Windows and server bundles passed fresh-extraction checks: release/API/document identity, frontend assets, clean state and private-file allowlists (26/20 files). Windows also passed repeat-start reuse, shutdown and ownership reacquisition. The installed Desktop copy preserves its private runtime; retain the immediately previous 0.5.0 archives alongside 0.6.0 and recycle older build copies.

## 31 October 2026 - release 0.5.0: LinkedIn account connection

- Implemented OAuth/OIDC authorization with one-time cookie/state, nonce and RSA signature/issuer/audience/expiry validation, matching userinfo, initiating-session validation, active membership and current workspace/company checks.
- Settings has Connect LinkedIn, automatic account naming, owner-bound reconnect/disconnect/check, a short onboarding checklist, capability explanations and collapsed administrator configuration. Existing labels can be connected by their administrator without replacing account/campaign IDs.
- Store access tokens only in encrypted private infrastructure; store validated owner/account metadata in Sheets. Reconnect checks account identity, removes superseded local tokens, and never restarts paused campaigns. Automatic read-only checks run about every 15 minutes while the server runs; failures/expiry pause campaigns. No automatic token refresh is promised.
- Approved-message handoff checks current message revision, account ownership, lead approval, replies and opt-out server-side. Copy/open does not send, count delivery, advance sequences or update CRM outcomes.
- Live invitations, messages, relationship/profile checks and reply sync remain unavailable. No LinkedIn developer app was configured or real account authorization performed during delivery. Local callback acceptance, actual consent/reconnect/revocation and hosted browser/domain behavior still need dedicated service validation.
- Validation: production build and all 108 automated tests passed, including cryptographic token validation, replay/ownership/stale-session rejection, save failure rollback, credential expiry/restart and handoff eligibility. Windows and server packages passed fresh-extraction startup/API/frontend/document/allowlist checks (26/20 files). Windows repeat-start, shutdown and ownership reacquisition passed. Visual inspection of Settings passed in the updated installed portable app; its existing Sheets connection and local model remained available. LinkedIn developer configuration is absent, so actual LinkedIn authorization and outreach remain unverified.
- Delivery retains only the current 0.5.0 distributions and immediately previous 0.4.1 archives; obsolete build test extractions are recycled. Desktop has one BREKTRA launcher; the share-ZIP shortcut is in release. Private runtime/configuration files are preserved.

## 30 October 2026 - release 0.4.1: Ollama startup feedback

- Confirmed the running 0.4.0 API returns an installation-required error on this PC; no standard or PATH Ollama installation was found.
- Added explicit missing-installation health guidance, startup progress and inline startup errors beside the AI controls. Added absolute PATH discovery for custom Windows installations.
- First-time installation and model download remain separate steps; these changes do not imply verified inference.
- Validation: build and all 102 tests passed; Windows and server packages passed fresh extraction/startup, release/document, frontend and private-file allowlist checks. With user approval, installed the signature-verified official Windows Ollama; the configured running app returned success from Start Ollama and detected its real local API. No model is installed yet, so inference remains unverified. Restored the same Sheets connection from the user's original key after discovering a pre-existing saved-key mismatch on restart; retained the unreadable encrypted files locally.

## 27 October 2026 - release 0.4.0: guided local setup

- Replaced `.env`/terminal instructions in Settings with credential selection, service-account email copying, spreadsheet URL/ID, a read-only access/data check and a checked connection action. Missing control tabs are created only on connection. Checks expire and cannot be reused; changed current/target data requires a fresh check.
- Local setup choices and credentials save through existing encrypted private storage and reload on startup. Activation switches the app to real Sheets mode immediately without importing demo data. Target campaigns and mailbox sending are paused and interrupted intents remain uncertain; concurrent mutations and requests from the old workspace cannot overwrite newly loaded state. Single-writer locking remains enforced.
- Added local buttons to start an installed Windows Ollama, download curated models with streamed progress/cancel/retry, and select compatible installed models. Successful model installation is verified before it is selected. No model was downloaded during automated testing.
- Management permissions protect setup; hosted/authenticated or explicit environment-only configurations disable local mutations. Advanced `BREKTRA_USE_ENV=1` preserves operator/test control. Existing real connections retain reconnect rather than exposing unsafe workspace switching.
- Updated setup documentation and packaging. Google account authorization, key creation, sheet sharing and first-time Ollama installation still require the user. Live Google/Ollama acceptance and browser visual verification remain unverified; tests use mocks/local HTTP and actual local encryption.

Validation: production build and all 101 automated checks pass (92 existing checks plus 9 setup checks), including read-only/expired/stale checks, safe activation, encryption/reload, permission denial and model failure/cancel/retry. Both distributions pass fresh-extraction verification with clean demo/setup status, private-file allowlists (26 Windows files, 20 server files), release/API/document identity, frontend serving, and bundled company preparation. Windows additionally verifies the setup UI asset, repeat-start reuse, shutdown, ownership reacquisition and demo reset. The server bundle rejects incomplete hosted configuration. No live send, actual model download or production workspace setup was performed; real provider and visual walkthrough checks remain unverified.

Artifacts: `D:\BREKTRA\release\BREKTRA-Windows-x64.zip` and `D:\BREKTRA\release\BREKTRA-Server.tar.gz`. Both contain `LOCAL_SETUP.md`. Local source/documents are suitable for GitHub; private infrastructure and generated archives remain excluded by `.gitignore`.

## 27 October 2026 - release 0.3.0: company-preparation foundation

Implementation of the twelve-shard roadmap is authorized and started. This release delivers optional **single-company preparation**, not the completed shared-company MVP.

- Settings → Company setup provides a read-only complete-state preview, record counts, unresolved-send counts and conservative role mapping. Applying requires a backup acknowledgement, an unchanged state fingerprint and no in-flight send/generation. No production data migrates automatically.
- Added Companies, CompanyMemberships and immutable CompanyMigrations records. Scoped business records and historical input snapshots retain IDs, facts, reviews, provider IDs and uncertainty while gaining company ownership. Campaigns and mailbox sending are paused at cutover. Owned records use schema v2 so older apps reject them rather than silently discard scope.
- Validates ownership/reference closure, memberships and active admins. New single-company writes inherit scope; ownership edits/foreign references fail. Legacy team changes mirror into prepared memberships. Existing workspace permissions remain unchanged; the proposed company permission matrix is a tested contract only.
- Runtime refuses multiple/archived companies on load, mutation and reconnect before publishing or saving them. P1.2 API/service/worker isolation, P1.3 company switching and the remaining roadmap are not implemented.
- Added migration/downgrade/restore guidance and synchronized roadmap status. Source specification and existing uncommitted application work are preserved.

Baseline validation: build and all 73 existing checks passed; both 0.2.0 distribution workflows and fresh-extraction verifiers passed before editing. Foundation validation: build and 92 checks passed, including new ownership/migration/recovery checks, mocked atomic Sheets persistence and authenticated HTTP admin/stale-preview workflows.

Both 0.3.0 distribution bundles passed fresh-extraction verification: API/VERSION.txt release identity, clean initial state, frontend/assets, bundled document hashes, actual bundled demo company preview/apply and private-file allowlists (25 Windows files, 19 server files). Windows repeat-start reuse, shutdown, ownership reacquisition and demo reset passed; the server bundle rejected incomplete hosted configuration. These are local/demo packaging checks, not external deployment or live Google acceptance.

Artifacts: `D:\BREKTRA\release\BREKTRA-Windows-x64.zip` and `D:\BREKTRA\release\BREKTRA-Server.tar.gz`. The archives include the roadmap and company migration guide; configured personal/runtime/company data is excluded. Existing configured copies need a restart to load rebuilt code.

Limits: no dedicated Google workspace credentials/recipient are configured here, so live Sheets mutation/backup restore, Gmail OAuth/recipient testing, actual Ollama and external deployment are unverified. A 5,000-lead CPU-only preview/preparation check measured 61/62 ms; it does not validate Sheets capacity or quotas. Browser visual verification was attempted but the automation tool stopped it because it could not verify the browser URL. No visual pass or multi-company privacy is claimed.

## 26 October 2026 - release 0.2.0 (update 2, patch 0)

Established MAJOR.UPDATE.PATCH numbering for the existing outreach feature set, using package.json as the source for UI/API and generated package metadata. Added current-release labels across maintained Markdown documents, a changelog, bundled ABOUT/version history, build-time consistency checking, and the standing requirement to keep versions aligned with actual delivered work. Earlier dated entries retain their historical meaning and validation limits.

Validation: version consistency across all 9 maintained Markdown documents, TypeScript/Vite build, and all 73 automated checks pass. Both distribution bundles passed fresh-extraction checks for matching API/VERSION.txt release numbers, clean workspace, frontend/assets, bundled document hashes, and private-file allowlists (23 Windows files and 17 server files). Windows launcher repeat-start reuse, shutdown, and ownership reacquisition passed; the server bundle rejected incomplete hosted configuration. No external service validation or new LinkedIn transport is implied.

Release paths: `D:\BREKTRA\release\BREKTRA-Windows-x64.zip` and `D:\BREKTRA\release\BREKTRA-Server.tar.gz`. Archive names stay stable; each bundle contains VERSION.txt identifying 0.2.0.

## 25 October 2026 - outreach expansion and shared team server

The user authorized implementing the five missing product areas and selected Gmail/Google Workspace plus a single hosted workspace server accessed by teammate browsers, with Ollama on that server. `OUTREACH_EXPANSION_PLAN.md` records the scope and `HOSTED_SETUP.md` records setup/acceptance limits.

Implemented in source:

- Campaign-local sequence editor with ordered steps, delays, explicit enrollment, separate lead approval, per-message exact-version review, legacy-queue isolation, schedule/shared budgets, reply/opt-out/rejection stops and audited explicit resumption. Template values use supplied facts only. LinkedIn steps simulate in demo and remain blocked in real workspaces.
- Gmail API authorization-code/state/PKCE flow, encrypted server-side refresh/client credentials, explicit mailbox sending switch, shared budgets, plain-text MIME sending, stable Message-IDs, known rejection versus unknown-result handling, sent-copy reconciliation and audited admin not-sent resolution followed by another review. Gmail acceptance is never labeled recipient delivery. Real Google authorization has not been performed.
- One new Inbox navigation item: conversation list/pane, safe plain text, unread/done, team assignment, exact-text reviewed replies, scoped/paginated provider sync and duplicate prevention. New incoming messages invalidate stale reply approval. Manual replies stop automatic follow-ups. Closed, finished conversations stop consuming active tracking capacity. Incomplete sync blocks sending.
- Lead detail/evidence dialog with public HTTPS company-page metadata, listed website email evidence, domain MX checks, source/time and accept/reject. Private/reserved destinations, credentials/custom ports, oversized/invalid pages and unsafe redirects are blocked; DNS is pinned for the TLS connection. No guessed personal addresses/profile facts, paid enrichment database or deliverability guarantee. Imports can now use name plus email without a LinkedIn URL; such leads cannot enter LinkedIn steps.
- Explicit hosted mode: one Sheets-backed workspace/runner, HTTPS public-origin configuration, owner bootstrap, separate password sessions, expiring one-use invitation links, owner/admin/operator/reviewer/viewer permissions, session revocation, owner recovery and actor audit records. API guards cover original routes too; draft/sequence revision checks prevent stale team edits. All team roles read the shared workspace; assignments are not row-level privacy. No external hosting was provisioned.
- Progressive disclosure: only Inbox is added to navigation; sequences belong to campaigns, enrichment to lead details, and Gmail/team controls are collapsed in Settings. Original campaigns remain unchanged unless a sequence is enabled. Browser demo walkthrough verified Inbox-to-review and sequence setup, with layout checks at normal, 800px and 390px widths and no horizontal overflow. Screenshot: `docs/outreach-preview.png` (demo only).
- A clean hosted server bundle (`pnpm package:server`), startup/allowlist verifier (`pnpm verify:server`), environment template and optional Dockerfile. Docker execution and external DNS/TLS deployment remain unverified; Node bundle smoke tests are reported separately from real deployment.

Validation: TypeScript/Vite build and all 73 automated checks pass. The tests use stateful mocked Gmail/Sheets, local HTTP browser-session equivalents and real local credential encryption. They cover permissions, invitations/password changes, version conflicts, exact payloads, MIME/header safety, sync pagination/reply races, stopped/rejected/unknown sends, result-save failures/restart, SSRF guards, source evidence and email-only leads. No real invitation/email was sent. Fresh Windows ZIP extraction passed startup, health/workspace, frontend/assets, document hashes, repeat-start reuse, shutdown and ownership reacquisition. The server archive passed standalone bundle startup/API/frontend/document checks and rejected incomplete hosted configuration. All 19 Windows archive files and 13 server archive files matched their allowlists, excluding private credentials, sessions and runtime data. Docker and external TLS/Google deployment were not tested. All earlier entries below are historical.

Still required before live use: dedicated Sheets service testing; Google OAuth project/consent/test-user setup and any production verification; an intended test mailbox/recipient; hosted domain/TLS/private storage/backup deployment; actual hosted Ollama validation. Live LinkedIn login/profile checks/invitations/messages, source CRM writeback, Windows system notifications, advanced branching, paid/profile enrichment, multi-tenant SaaS/horizontal scaling and the remainder of the training-data privacy/export controls are not delivered by this expansion.

Release targets: `D:\BREKTRA\release\BREKTRA-Windows-x64.zip` and `D:\BREKTRA\release\BREKTRA-Server.tar.gz`. Share these fresh allowlisted archives, never a configured working directory.

## 25 October 2026 - stage 1 backend implementation

The backend plan is now being implemented. Existing uncommitted application work was preserved. Stage 1's persistence/recovery foundation and the initial stage 8 collection hooks are implemented:

- Versioned, validated control records with legacy migration, duplicate/profile/action and reference checks, useful invalid-state errors, and no fallback overwrite of bad saved data.
- Incremental row writes/deletions and grid growth in one atomic Sheets batch. External-edit detection pauses mutations/dispatch until reconnect; lost commit responses reconcile from remote state. Google Sheets remains the only application database.
- OS ownership locks for the physical local workspace and control spreadsheet ID across ports/copies. Cross-computer simultaneous use remains unsupported.
- Original intent timestamps and conservative budget reservation for unresolved outbound jobs. Interrupted outbound intents remain uncertain and cannot automatically repeat. Interrupted generations fail instead. Pause/edit/opt-out/reconnect cancels stale generations, including fast pause/resume and opt-out reversals.
- Explicit default-off example collection; immutable generation-input snapshots, model/prompt/settings metadata, original drafts, linked human revision/review records, and optional API review reasons. Identical revision retries deduplicate; demo data stays labeled, rejected feedback remains negative, and switching collection off stops new text capture. Existing drafts get no invented history.
- Initial committed Activity event types and a computer-local desktop preference contract. Windows alerts remain unimplemented.
- Upgrade/recovery instructions in `PERSISTENCE.md`, bundled alongside the plan, notes and this status document. A reusable `scripts/verify-portable.ps1` checks the packaged release.

Validation: `pnpm build`, all 48 automated checks and `pnpm package:windows` pass. A fresh extraction outside the repository passed packaged startup, health identity, clean demo workspace, frontend/assets, document hashes, repeat-start reuse, shutdown and ownership reacquisition after forced stop. All 17 packaged files matched the release allowlist; credentials, `.env`, sessions, collected records, logs and runtime state were excluded. Current delivery: `D:\BREKTRA\release\BREKTRA-Windows-x64.zip`. The entries below are historical releases.

Tests cover stateful mocked Sheets transactions, accepted-but-unacknowledged and rejected writes, invalid records/migrations/conflicts/deletions/restart, overlapping mutations, ownership, budgets, cancellation, and collection/review hooks. Dedicated live Sheets mutation/restart tests remain necessary before stage 1's real-service acceptance is complete. No live Sheets credentials, actual Ollama inference or LinkedIn actions were verified. No invitation or pitch was sent.

Remaining: stage 2 configuration UI/account sessions; stages 3-6 profile/client approval/CRM/live sending; stage 7 desktop notifications; stage 8 inspection/exclusion/deletion/retention/privacy-reviewed exports/evaluation splits; stage 9 service validation and practical size/quota benchmarks. Human-readable reasons can already be supplied through the review API; a review-reason UI remains future work.

## 25 October 2026 — future AI dataset planning

Added stage 8 to `BACKEND_IMPLEMENTATION_PLAN.md` for generation-input snapshots, original drafts, human revisions/reasons, separate lead/pitch decisions, verified outcomes, dedicated Sheets records, collection/privacy/deletion/retention controls, reviewed local exports and separate evaluation examples. Collection hooks start with backend stage 1 so early work can be captured; actual training remains a later decision. Final release validation is now stage 9. Updated working notes and their copies in `BREKTRA_Docs`. Dataset collection itself is not implemented.

Rebuilt the portable ZIP with the updated documents. Build and all 27 tests passed. A fresh extraction passed health/workspace, frontend/assets, document hashes, repeat-start process reuse, shutdown and private-file inspection. Current release: `D:\BREKTRA\release\BREKTRA-Windows-x64.zip`; SHA-256: `26875B7B8E57D837C2842F1F04553041B32AF931813786B9D3AEDC16F728C11E`. This supersedes the archives recorded below.

## 25 October 2026 — notes, backend plan and portable rebuild

Later planning revision: rewrote `BACKEND_IMPLEMENTATION_PLAN.md` in plain language and added lead/client approval plus configurable Windows system notifications (review alerts, approval decisions, replies/acceptances, essential errors, reminders, quiet hours, privacy, sound, test notifications and background delivery). These remain planned features. Updated working notes and the copies in `BREKTRA_Docs`.

Rebuilt the portable package with these revised documents. Build and all 27 tests passed; a fresh extraction passed API/workspace, frontend/assets, document hashes, repeat-start reuse, shutdown and private-file inspection. No live integrations or notifications were implemented/tested. The current release supersedes the earlier archive below; current ZIP SHA-256: `D18560D9CB010CC4C046CAE6B73D9CEA080BBAFCE9AFBA42EB5A7219366B8835`.

The user scoped this step to documenting the live backend implementation plan and rebuilding the current app. No live backend features were added. See `WORKING_NOTES.md` for standing requirements and `BACKEND_IMPLEMENTATION_PLAN.md` for the phased implementation and acceptance criteria. Root `AGENTS.md` points future work to these documents; both documents are also copied to `C:\Users\FLIPTRONICS\Documents\BREKTRA_Docs` and bundled in the portable ZIP.

`pnpm package:windows` passed (TypeScript, Vite and portable bundling); `pnpm test` passed all 27 checks. A first packaging attempt encountered the running portable runtime's Windows file lock. The packager now reuses an existing runtime only when its bytes match the staged runtime, and the repeated build passed without stopping that app session.

A fresh ZIP extraction outside the repository passed startup, health identity, demo workspace, frontend/assets, packaged-document hash checks, repeat-start process reuse, and shutdown. The archive had 20 entries and no `.env`, credentials, sessions, runtime state or logs. Validation used the packaged PowerShell launch scripts with `-NoBrowser`; no interactive visual walkthrough or live integration validation was performed in this step.

Release: `D:\BREKTRA\release\BREKTRA-Windows-x64.zip`.
SHA-256: `5016325A0568389F5F3599EB46E95BE51D5004FD02B97EB0A6BB3049F400371D`.
Existing uncommitted application changes were preserved and included in this build. The previously running app needs a restart to load the rebuilt version.

## Delivered

- Six connected screens: dashboard, campaigns, leads, review queue, activity/jobs, settings.
- React frontend and Node API served from a single loopback port.
- Sample campaign flow and explicit demo-only outbound simulations.
- Google Sheets source preview/import and control persistence adapter.
- Ollama structured draft generation adapter and health checks.
- Queue eligibility, opt-outs, budgets, deduplication, intent recording, failure pause, and restart uncertainty handling.

## Earlier foundation sequence (superseded by BACKEND_IMPLEMENTATION_PLAN.md)

1. Validate real Sheets credentials, source mapping, persistence, and restart recovery against a test spreadsheet.
2. Validate Ollama quality/latency on representative supplied facts; record model/prompt versions.
3. Prove local LinkedIn session reuse, profile reads, relationship checks, and outcome verification behind the isolated adapter.
4. Add mapped status writeback to source CRM tabs with stable row lookup and reconciliation.
5. Add explicitly reviewed live action experiments only after the adapter can verify outcomes; retain uncertain states instead of retrying blindly.
6. Add acceptance/reply checks, automatic follow-up stops, session-expiry handling, and account controls.
7. Strengthen schema migrations, incremental control writes, single-process locking, and workspace-size benchmarks before scaling.
8. Expand templates, reporting, message variants, prompt versions, and multiple active accounts based on measurements.

## Validation limits

The production build and 22 automated checks pass. The browser walkthrough verified campaign creation/start, queue processing, draft editing/approval, and recorded simulated delivery. The narrow local preview was visually checked. Test-created demo state was cleared by restarting the server.

A portable Windows x64 ZIP includes the app, its Node runtime, double-click start/stop launchers, and software license notices. Startup, repeat-start reuse, stopping, and standalone operation from an extracted folder outside the repository were verified. The archive was checked to exclude credentials, `.env`, sessions, and runtime logs.

Automated tests use demo data and mocked persistence failures. Live Google credentials, real spreadsheet mutation, Ollama inference, and LinkedIn browser actions require separate integration validation. No LinkedIn message or invitation is sent by this codebase.
