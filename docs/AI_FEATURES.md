# AquaLog AI feature guide

## Configuration and boundaries

Set `AI_PROVIDER=groq` in the root `.env` and supply `GROQ_API_KEY` to the backend only. The text model is `openai/gpt-oss-120b`, the vision model is `qwen/qwen3.8-27b` and speech uses `whisper-large-v3-turbo`. Each has a corresponding GROQ_*_MODEL setting. Gemini remains an optional text and vision alternative. Switching providers requires restarting the backend. The provider button in Aqua checks model availability. Listing a model does not establish inference quality.

The SDK uses a 25-second timeout, one retry and a 45-second cancellation deadline. Server-side schemas validate output. Identical requests can reuse short-lived results. The provider receives the content needed for each operation. Text filtering is best effort. Omit personal details, faces, passwords, contacts and private identifiers from questions and evidence. Uploaded media can contain information that text filters cannot remove.

## Student intake

1. Open Report an issue. Add photos and choose **Analyze with AI**. Approve external processing only for suitable images. The server checks ownership, re-encodes at most three photos and sends actual image bytes. It can read local files or authenticated Cloudinary assets.
2. Review the proposed title, category, severity, description, observations, actions and uncertainties. Irrelevant images receive a warning. Photographs do not establish water quality or contamination. Manual edits have priority. Replacing evidence clears photo-derived fields and cancels outstanding work.
3. **Save draft** stores the review, ordered file hashes and field sources in the signed-in browser profile. Reopen from Offline drafts & sync. An invalidated review needs fresh analysis. Older drafts without field provenance retain their text for manual review. The server verifies the fingerprint again when a reviewed complaint is submitted.
4. In Classification choose **Record complaint**. Use English, Hindi, Kannada or automatic detection for Hinglish. Stop, preview, discard or authorize **Transcribe and fill report**. The browser normalizes up to 60 seconds to mono 16 kHz WAV. The server uses Whisper and then extracts editable fields. Select a confirmed campus match or correct the map manually. No coordinates are inferred. Audio stays in memory for processing. The transcript can be reused for one minute.
5. Enable **Compare redacted text** to request cross-language semantic matching. The server takes up to eight nearby active candidates from the last 30 days after category, asset or wording checks. Other reporters' descriptions are masked. Review reasons, support with evidence or submit separately. Manual matching remains available on provider failure.

## Aqua and read-only functions

Use **New conversation** to change topics. **Clear conversation** removes the selected thread. The interface loads the latest 40 messages across accessible threads. Routing uses up to six previous turns for the same owner, role and thread, with sanitized questions capped at 180 characters each and counts of returned references. The server resolves ordinals and pronouns from previously returned links and checks current access. Use an explicit code when a reference is ambiguous. Scope, context and inspection rows can arrive incrementally. Aqua renders verified records as Markdown. It cannot change status or run arbitrary database queries.

| Scope | Functions |
| --- | --- |
| Campus, weather and assets | getCampusHealthSummary, getCriticalAssets, getAssetDetails, getInspectionHistory, getWeatherForecast, getRiskSummary |
| Authorized complaints | getTotalComplaints, getPendingComplaints, getResolvedComplaints, getComplaintDetails, getRecurringIssues, getRecentActivity, getComplaintsByZone |
| Personal, assignment and performance views | getMyComplaints, getAssignedTasks, getMaintenancePerformance |

Students see their own complaints, staff see assignments and administrators see campus records. Staff do not receive the personal-report tool. Students cannot select assignment or maintenance-performance tools. The server resolves asset names, codes and zones against inventory. If routing fails, a local search handles supported intents. A follow-up with no valid record asks for a code.

## Maintenance, risk and verification

- **Get AI Maintenance Guidance** on Overview requires an assigned or in-progress task. The task page also offers guidance. Consent before sharing a photo. The system combines controlled actions with category-specific responses, equipment and escalation for plastic, obstruction, water, damage, vegetation, overflow and sewage. Recommendations remain advisory.
- **Explain Risk with AI** on an asset uses the [weighted algorithm](RISK_ALGORITHM.md). The server computes factor points using included weights. Groq composes an explanation with validated fact slots and selects preventive measures. Only server data can fill score, band, leading factors, incident counts, inspection and resolution history. Rainfall is timestamp-checked. Missing or invalid AI output produces a labeled local explanation. Risk does not certify a hazard.
- Administrators open a pending verification and select **Compare Before & After with AI**. The labeled pair travels together after consent. Expand photos and review site consistency, changes, remaining issues and uncertainty. The comparison is saved. Only administrators can resolve, reassign with a reason or request additional evidence.

## Reports and limitations

Administrators open Analytics or Reports for daily, weekly, monthly, maintenance and environmental summaries. Time ranges use submission dates in IST over 1, 7 or 30 days, with 30 days for both specialized reports. Health and rainfall reflect current snapshots. The server computes totals and trends. Groq ranks facts, chooses advisory actions and selects an SDG focus. Regenerate, reopen up to 30 saved reports, download PDF or export the complaint rows as CSV. The separate executive summary uses the filtered selection.

Caches, counters and throttles are in process. Real-world photos, speech, dialects and maintainers' judgments require field validation. Sensor integration is future work. See [verification](TEST_REPORT.md) and [the walkthrough](DEMO_SCRIPT.md).
