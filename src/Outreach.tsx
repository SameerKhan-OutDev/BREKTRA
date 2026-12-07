import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronRight, Clock3, ExternalLink, Mail, Plus, RefreshCw, Search, ShieldCheck, Sparkles, Trash2, Users, X } from "lucide-react";
import type { Campaign, Lead, State, Workspace } from "../shared/types";
import type { SequenceStep, StepKind, TeamRole, OutreachAction } from "../shared/outreach";
import { featureApi as api, usePermission, type Action } from "./access";
import { LinkedInHandoff } from "./LinkedInHandoff";
const stamp = (value: string) => new Date(value).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
const channel = (kind: StepKind) => kind === "email" ? "Email" : kind === "linkedin_request" ? "LinkedIn request" : "LinkedIn message";
function Dialog({ title, close, children }: { title:string; close:()=>void; children:ReactNode }) {
  const ref = useRef<HTMLDivElement>(null), onClose = useRef(close); onClose.current = close;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement, overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const items = () => [...(ref.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href]') || [])];
    items()[0]?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose.current();
      if (e.key === "Tab") { const list = items(), first = list[0], last = list.at(-1); if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); } }
    };
    document.addEventListener("keydown", key);
    return () => { document.body.style.overflow = overflow; document.removeEventListener("keydown", key); previous?.focus(); };
  }, []);
  return <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}><div className="modal feature-dialog" role="dialog" aria-modal="true" aria-labelledby="feature-dialog-title" ref={ref}>
    <div className="modal-head"><h2 id="feature-dialog-title">{title}</h2><button className="icon-button" aria-label="Close dialog" onClick={close}><X size={20}/></button></div>{children}
  </div></div>;
}
function Empty({children}:{children:ReactNode}) { return <div className="feature-empty">{children}</div>; }
function useLocalAction(perform:Action) {
  const [error,setError] = useState("");
  const run:Action = (fn,message) => {setError("");return perform(async()=>{try{return await fn();}catch(e){setError(e instanceof Error?e.message:"The operation failed.");throw e;}},message);};
  return {error,run};
}

export function SequenceDialog({ campaign, s, action: perform, busy, close }: {campaign:Campaign;s:State;action:Action;busy:boolean;close:()=>void}) {
  const saved = s.sequences.find((q) => q.campaignId === campaign.id), operate = usePermission("operate");
  const {error,run:action} = useLocalAction(perform);
  const [baseVersion,setBaseVersion] = useState(saved?.version || 0);
  const [enabled, setEnabled] = useState(saved?.enabled || false), [mailboxId, setMailbox] = useState(saved?.mailboxId || s.mailboxes[0]?.id || "");
  const [steps, setSteps] = useState<SequenceStep[]>(() => saved?.steps || [{ id: crypto.randomUUID(), kind: campaign.mode === "requests" ? "linkedin_request" : "email", delayHours: 0, subject: "A question for {{leadCompany}}", body: "Hi {{firstName}}, {{selling}} Would it be useful to compare notes?" }]);
  const [selected, setSelected] = useState<string[]>([]), [notice, setNotice] = useState("");
  const [resumeId,setResumeId] = useState(""), [resumeReason,setResumeReason] = useState("");
  const enrollments = s.enrollments.filter((e) => e.campaignId === campaign.id);
  const leads = s.leads.filter((l) => l.sourceId === campaign.sourceId && l.accountId === campaign.accountId && !l.optedOut && !l.repliedAt);
  const editable = operate && campaign.status !== "running";
  const update = (index:number, values:Partial<SequenceStep>) => setSteps((list) => list.map((step, i) => i === index ? {...step,...values} : step));
  const save = async () => { const ok = await action(async () => {const result=await api(`/campaigns/${campaign.id}/sequence`, "PUT", {expectedVersion:baseVersion,enabled,mailboxId,steps});setBaseVersion(result.version);}, "Sequence saved."); if (ok) setNotice("Saved. Select leads below, enroll them, then start the campaign. Each message still needs review."); };
  return <Dialog title={`Sequence · ${campaign.name}`} close={close}><div className="feature-body">
    <p className="feature-intro">A short, ordered follow-up plan. Replies and opt-outs stop further steps. Your existing campaign stays unchanged until you enable and save a sequence.</p>
    <div className="note"><ShieldCheck size={16}/><span>Gmail is the first live channel after connection. LinkedIn steps simulate in demo and remain blocked in real workspaces until its account adapter is connected.</span></div>
    {notice && <p className="feature-notice" role="status">{notice}</p>}
    {error && <p className="feature-error" role="alert">{error}</p>}
    <fieldset disabled={!editable || busy} className="feature-fields">
      <label className="feature-check"><input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)}/>Use this sequence instead of the original campaign queue</label>
      {steps.some((step) => step.kind === "email") && <label className="field"><span>Sending mailbox</span><select value={mailboxId} onChange={(e) => setMailbox(e.target.value)}><option value="">Choose a connected mailbox</option>{s.mailboxes.map((m) => <option key={m.id} value={m.id}>{m.email}{m.provider === "demo" ? " · demo" : ""}</option>)}</select></label>}
      <div className="sequence-steps">{steps.map((step,index) => <section className="sequence-step" key={step.id}>
        <div className="sequence-step-head"><span className="step-number">{index+1}</span><strong>{channel(step.kind)}</strong><button type="button" className="icon-button" aria-label={`Remove step ${index+1}`} disabled={steps.length === 1} onClick={() => setSteps((list) => list.filter((_, i) => i !== index))}><Trash2 size={15}/></button></div>
        <div className="feature-row"><label className="field"><span>Channel</span><select value={step.kind} onChange={(e) => update(index,{kind:e.target.value as StepKind})}>{campaign.mode !== "requests" && <option value="email">Email</option>}{campaign.mode !== "pitching" && <option value="linkedin_request">LinkedIn request</option>}{campaign.mode !== "requests" && <option value="linkedin_message">LinkedIn message</option>}</select></label><label className="field"><span>{index ? "Wait after previous step (hours)" : "Initial wait (hours)"}</span><input type="number" min={0} max={720} value={step.delayHours} onChange={(e) => update(index,{delayHours:Number(e.target.value)})}/></label></div>
        {step.kind === "email" && <label className="field"><span>Subject</span><input maxLength={200} value={step.subject} onChange={(e) => update(index,{subject:e.target.value})}/></label>}
        <label className="field"><span>{step.kind === "linkedin_request" ? "Optional note" : "Message template"}</span><textarea rows={4} maxLength={6000} value={step.body} onChange={(e) => update(index,{body:e.target.value})}/></label>
      </section>)}</div>
      <small className="feature-help">{"Use {{firstName}}, {{name}}, {{leadCompany}}, {{title}}, {{company}} and {{selling}}. Missing facts stop the step instead of being invented."}</small>
      <div className="feature-actions"><button className="button" disabled={steps.length >= 8} onClick={() => setSteps((list) => [...list,{id:crypto.randomUUID(),kind:campaign.mode === "requests" ? "linkedin_request" : "email",delayHours:48,subject:"Following up",body:"Hi {{firstName}}, would this be relevant for {{leadCompany}}?"}])}><Plus size={15}/>Add step</button><button className="button primary" onClick={() => void save()}>Save sequence</button></div>
    </fieldset>
    {!editable && <p className="feature-help">{operate ? "Pause the campaign to change its steps." : "Your role can view this sequence."}</p>}
    <p className="feature-help">Saving changed steps stops existing enrollments and cancels unsent sequence drafts. It never deletes send history.</p>
    {s.jobs.some((j) => j.campaignId === campaign.id && j.status === "queued") && <div className="note"><Clock3 size={16}/><span>Original jobs are still queued. Pause this campaign and cancel that queued work before enabling a sequence.</span><button className="button" disabled={busy || !editable} onClick={() => void action(() => api(`/campaigns/${campaign.id}/cancel-queued`,"POST"),"Original queued work cancelled.")}>Cancel queued work</button></div>}
    {saved?.enabled && <section className="feature-section"><h3>Enroll leads</h3><p>Only the selected campaign's leads appear. Supplied email addresses are required for email steps.</p>
      <div className="enrollment-list">{leads.map((lead) => { const enrolled = enrollments.some((e) => e.leadId === lead.id && (e.status === "active" || e.sequenceVersion === saved.version)); return <label className="feature-check" key={lead.id}><input type="checkbox" disabled={enrolled || !operate || busy || lead.outreachApproval !== "approved"} checked={selected.includes(lead.id)} onChange={(e) => setSelected((list) => e.target.checked ? [...list,lead.id] : list.filter((id) => id !== lead.id))}/><span>{lead.name}<small>{lead.email || "No email supplied"}{enrolled ? " · Already enrolled" : lead.outreachApproval !== "approved" ? " · Approve this lead in Leads first" : ""}</small></span></label>; })}</div>
      <button hidden={!operate} className="button primary" disabled={!selected.length || busy || !operate} onClick={() => void action(() => api(`/campaigns/${campaign.id}/enrollments`,"POST",{leadIds:selected}),"Leads enrolled. Start the campaign to prepare messages for review.").then((ok) => {if(ok)setSelected([]);})}>Enroll {selected.length || "selected"} leads</button>
    </section>}
    {!!enrollments.length && <section className="feature-section"><h3>Enrollment progress</h3>{enrollments.map((e) => <div className="feature-list-row" key={e.id}><div><strong>{s.leads.find((l) => l.id === e.leadId)?.name}</strong><small>Step {e.stepIndex+1} · {e.detail}</small></div><span className="badge neutral">{e.status}</span>{operate && ["stopped","replied"].includes(e.status) && e.sequenceVersion === saved?.version && <button className="button" disabled={busy} onClick={() => {setResumeId(e.id);setResumeReason("");}}>Resume…</button>}</div>)}{resumeId && <div className="evidence-box"><label className="field"><span>Why should outreach resume after this stop/reply?</span><input value={resumeReason} maxLength={1000} onChange={(e) => setResumeReason(e.target.value)}/></label><p className="feature-help">This clears this lead's reply stop and resumes only this enrollment. Unsent messages still need review.</p><button className="button" disabled={busy || resumeReason.trim().length < 5} onClick={() => void action(() => api(`/enrollments/${resumeId}/resume`,"POST",{reason:resumeReason}),"Enrollment explicitly resumed; review the next message before sending.").then((ok)=>{if(ok)setResumeId("");})}>Confirm explicit resume</button></div>}</section>}
  </div></Dialog>;
}

export function LeadDetails({lead,s,action:perform,busy,close}:{lead:Lead;s:State;action:Action;busy:boolean;close:()=>void}) {
  const {error,run:action} = useLocalAction(perform);
  const operate = usePermission("operate"), review = usePermission("review"), [email,setEmail] = useState(lead.email || ""), [website,setWebsite] = useState(lead.website || "");
  const evidence = s.enrichments.filter((e) => e.leadId === lead.id).sort((a,b) => b.checkedAt.localeCompare(a.checkedAt));
  const [resumeReason,setResumeReason] = useState("");
  const [tags, setTags] = useState((lead.tags ?? []).join(", "));
  return <Dialog title={lead.name} close={close}><div className="feature-body">
    <p className="feature-intro">{lead.title} · {lead.company}</p>
    {error && <p className="feature-error" role="alert">{error}</p>}
    <div className="evidence-box"><strong>Lead outreach approval: {lead.outreachApproval || "pending"}</strong><p>Separate from approving a message or accepting a LinkedIn invitation.</p>{review && <div className="feature-actions"><button className="button" disabled={busy} onClick={() => void action(() => api(`/leads/${lead.id}/approval`,"PATCH",{decision:"rejected"}),"Lead rejected for outreach.")}>Reject lead</button><button className="button primary" disabled={busy || lead.optedOut} onClick={() => void action(() => api(`/leads/${lead.id}/approval`,"PATCH",{decision:"approved"}),"Lead approved for outreach. Messages still require their own review.")}>Approve lead</button></div>}</div>
    {lead.repliedAt && <div className="note"><ShieldCheck size={16}/><span>Reply recorded {stamp(lead.repliedAt)}. Further sequence outreach is stopped.</span></div>}
    {lead.repliedAt && operate && <details className="oauth-setup"><summary>Explicitly clear this reply stop</summary><label className="field"><span>Reason for allowing future outreach</span><input value={resumeReason} maxLength={1000} onChange={(e) => setResumeReason(e.target.value)}/></label><p className="feature-help">Existing stopped enrollments stay stopped. You must explicitly resume/enroll and review each new message.</p><button className="button" disabled={busy || resumeReason.trim().length < 5} onClick={() => void action(() => api(`/leads/${lead.id}/resume`,"POST",{reason:resumeReason}),"Reply stop cleared explicitly. No campaign was restarted.")}>Clear stop without restarting work</button></details>}
    <fieldset disabled={busy || !operate} className="feature-fields"><label className="field"><span>Supplied email address</span><input type="email" value={email} maxLength={320} onChange={(e) => setEmail(e.target.value)}/></label><label className="field"><span>Company website</span><input type="url" placeholder="https://company.example" value={website} onChange={(e) => setWebsite(e.target.value)}/></label>
    <div className="feature-actions"><button className="button" onClick={() => void action(() => api(`/leads/${lead.id}`,"PATCH",{email,website}),"Contact details saved. Any changed recipient needs review again.")}>Save contact details</button><button className="button primary" disabled={!website} onClick={() => void action(() => api(`/leads/${lead.id}/enrich`,"POST",{website}),"Company page checked. Review the evidence before accepting.")}><Sparkles size={15}/>Check company page</button></div></fieldset>
    <p className="feature-help">Checks a public HTTPS company page and, when supplied, the email domain's MX records. This does not verify a person's role or whether an individual mailbox exists.</p>
    <section className="feature-section"><h3>Evidence</h3>{!evidence.length ? <Empty>No company evidence yet. Add a website to check.</Empty> : evidence.map((e) => <article className="evidence-card" key={e.id}>
      <div className="feature-list-row"><a href={e.sourceUrl} target="_blank" rel="noreferrer">{new URL(e.sourceUrl).hostname}<ExternalLink size={12}/></a><span className="badge neutral">{e.status}</span></div><small>Checked {stamp(e.checkedAt)}</small><h4>{e.title || "No page title supplied"}</h4><p>{e.summary || "No description metadata supplied."}</p>
      {!!e.listedEmails.length && <p>Listed website emails: {e.listedEmails.join(", ")}. These are not verified personal addresses.</p>}<p>Email domain: {e.emailDomainStatus.replaceAll("_"," ")}</p>
      {e.status === "pending" && operate && <div className="feature-actions"><button className="button" disabled={busy} onClick={() => void action(() => api(`/enrichments/${e.id}`,"PATCH",{status:"rejected"}),"Evidence rejected.")}>Reject</button><button className="button primary" disabled={busy} onClick={() => void action(() => api(`/enrichments/${e.id}`,"PATCH",{status:"accepted"}),"Sourced company evidence added to lead notes.")}>Accept evidence</button></div>}
    </article>)}</section>
    <section className="feature-section">
      <h3>Tags</h3>
      {operate ? <form className="feature-fields" onSubmit={event => {
        event.preventDefault();
        void action(() => api(`/leads/${lead.id}/tags`, "PATCH", {
          tags: tags.split(",").map(tag => tag.trim()).filter(Boolean),
        }), "Lead tags saved.");
      }}>
        <label className="field"><span>Edit tags</span>
          <input value={tags} onChange={event => setTags(event.target.value)} disabled={busy} aria-describedby="lead-tag-help" />
          <small id="lead-tag-help">Separate up to 12 tags with commas. Each tag can have up to 40 characters.</small>
        </label>
        <div className="feature-actions"><button className="button" disabled={busy}>Save tags</button></div>
      </form> : <p>{lead.tags?.join(", ") || "No tags"}</p>}
    </section>
    <section className="feature-section"><h3>Supplied notes</h3><p className="message-text">{lead.notes || "No notes supplied."}</p></section>
  </div></Dialog>;
}

export function OutreachReview({s,action,busy}:{s:State;action:Action;busy:boolean}) {
  const review = usePermission("review"), operate = usePermission("operate"), manage = usePermission("manage");
  const [filter,setFilter] = useState("pending"), [selected,setSelected] = useState("");
  const list = s.outreachActions.filter((a) => filter === "all" || (filter === "pending" ? a.status === "pending" : a.status === filter));
  const current = list.find((a) => a.id === selected) || list[0];
  const [subject,setSubject] = useState(""), [body,setBody] = useState("");
  const [resolution,setResolution] = useState(""), [verifiedNotSent,setVerifiedNotSent] = useState(false);
  useEffect(() => {setSubject(current?.subject || "");setBody(current?.body || "");setResolution("");setVerifiedNotSent(false);},[current?.id,current?.revision]);
  const editable = current && ["pending","approved","failed"].includes(current.status);
  const conversation = s.conversations.find((c)=>c.id===current?.conversationId);
  const latestIncoming = s.messages.filter((m)=>m.conversationId===conversation?.id&&m.direction==="inbound").sort((a,b)=>b.at.localeCompare(a.at))[0];
  const save = (status: "pending"|"approved"|"rejected") => current && action(() => api(`/outreach/${encodeURIComponent(current.id)}`,"PUT",{expectedRevision:current.revision,expectedConversationVersion:conversation?.messageVersion || 1,subject,body,status}),status === "approved" ? "Exact message approved. Schedule and mailbox checks still apply." : "Review saved.");
  return <>
    <div className="section-toolbar"><div className="tabs">{["pending","approved","uncertain","all"].map((status) => <button key={status} className={filter === status ? "selected" : ""} onClick={() => setFilter(status)}>{status === "pending" ? "Needs review" : status}<span>{s.outreachActions.filter((a) => status === "all" || a.status === status).length}</span></button>)}</div></div>
    {!current ? <section className="panel"><Empty>No {filter === "all" ? "sequence or email" : filter} messages. Set up a campaign sequence or prepare a reply in Inbox.</Empty></section> : <div className="review-layout">
      <section className="panel draft-list">{list.map((a) => <button key={a.id} className={`draft-list-item ${a.id === current.id ? "active" : ""}`} onClick={() => setSelected(a.id)}><strong>{s.leads.find((l) => l.id === a.leadId)?.name}</strong><small>{channel(a.kind)} · {a.purpose === "reply" ? "Inbox reply" : "Sequence step"}</small><p>{a.subject || a.body}</p><span className="badge neutral">{a.status}</span></button>)}</section>
      <section className="panel draft-editor"><div className="panel-header"><div><h2>{channel(current.kind)} review</h2><p>{s.campaigns.find((c) => c.id === current.campaignId)?.name}</p></div><span className="badge neutral">Revision {current.revision}</span></div><div className="feature-body">
        <div className="evidence-box"><strong>Recipient</strong><p>{current.recipient || "Missing contact address"}</p>{current.kind === "email" && <small>From {s.mailboxes.find((m) => m.id === current.mailboxId)?.email}</small>}</div>
        {current.purpose === "reply" && latestIncoming && <div className="evidence-box"><strong>Latest incoming message</strong><p className="message-text">{latestIncoming.body}</p><small>{stamp(latestIncoming.at)}</small></div>}
        {current.kind === "email" && <label className="field"><span>Subject</span><input maxLength={200} readOnly={!editable || !review} value={subject} onChange={(e) => setSubject(e.target.value)}/></label>}
        <label className="field"><span>Exact message</span><textarea rows={9} maxLength={6000} readOnly={!editable || !review} value={body} onChange={(e) => setBody(e.target.value)}/></label>
        <p className="feature-help">{current.detail}</p><div className="note"><ShieldCheck size={16}/><span>{current.kind !== "email" ? "LinkedIn steps simulate in demo. Live LinkedIn sending is unavailable." : s.mailboxes.find((m) => m.id === current.mailboxId)?.provider === "demo" ? "This is a demo mailbox. Approval can queue a simulation; no email is sent." : "Approval permits this exact message to be sent through Gmail when the campaign and mailbox allow it. Gmail acceptance is not confirmed recipient delivery."}</span></div>
        {current.kind !== "email" && s.accounts.some((a) => a.linkedin) && <LinkedInHandoff kind="outreach" recordId={current.id} revision={current.revision} enabled={current.status === "approved" && body === current.body && subject === current.subject} action={action} busy={busy}/>}
        {editable && review && <div className="feature-actions"><button className="button danger-text" disabled={busy} onClick={() => void save("rejected")}>Reject</button><button className="button" disabled={busy} onClick={() => void save("pending")}>Save edits</button><button className="button primary" disabled={busy || (current.kind !== "linkedin_request" && body.trim().length < 10)} onClick={() => void save("approved")}><Check size={15}/>Approve exact message</button></div>}
        {current.status === "uncertain" && current.kind === "email" && operate && <button className="button" disabled={busy} onClick={() => void action(() => api(`/outreach/${encodeURIComponent(current.id)}/reconcile`,"POST"),"Matching sent copy verified. No resend performed.")}>Check Gmail sent copy</button>}
        {current.status === "uncertain" && current.kind === "email" && manage && <details className="oauth-setup"><summary>Resolve after manual investigation</summary><p className="feature-help">An empty search alone does not prove non-delivery. Check the correct Gmail account and provider records. This admin decision is audited and never sends anything by itself.</p><code className="feature-code">in:sent rfc822msgid:{current.messageId.replace(/[<>]/g,"")}</code><label className="field"><span>What did you verify?</span><textarea rows={3} maxLength={1000} value={resolution} onChange={(e)=>setResolution(e.target.value)}/></label><label className="feature-check"><input type="checkbox" checked={verifiedNotSent} onChange={(e)=>setVerifiedNotSent(e.target.checked)}/>I independently verified that this message was not sent.</label><button className="button" disabled={busy || !verifiedNotSent || resolution.trim().length < 10} onClick={()=>void action(()=>api(`/outreach/${encodeURIComponent(current.id)}/resolve-not-sent`,"POST",{verifiedNotSent,reason:resolution}),"Manual resolution recorded. Review again before any new send.")}>Record not-sent resolution</button></details>}
      </div></section>
    </div>}
  </>;
}

export function Inbox({s,action,busy,review}:{s:State;action:Action;busy:boolean;review:()=>void}) {
  const canReview = usePermission("review");
  const operate = usePermission("operate"), [query,setQuery] = useState(""), [filter,setFilter] = useState("open"), [selected,setSelected] = useState(""), [reply,setReply] = useState("");
  const list = s.conversations.filter((c) => (filter === "all" || (filter === "unread" ? c.unread : c.status === filter)) && `${c.subject} ${s.leads.find((l) => l.id === c.leadId)?.name}`.toLowerCase().includes(query.toLowerCase())).sort((a,b) => b.updatedAt.localeCompare(a.updatedAt));
  const conversation = list.find((c) => c.id === selected) || list[0], lead = s.leads.find((l) => l.id === conversation?.leadId);
  useEffect(() => setReply(""),[conversation?.id]);
  const messages = s.messages.filter((m) => m.conversationId === conversation?.id).sort((a,b) => a.at.localeCompare(b.at));
  const pending = s.outreachActions.find((a) => a.conversationId === conversation?.id && ["pending","approved","running","uncertain"].includes(a.status));
  const sync = () => action(async () => {for(const m of s.mailboxes.filter((m) => m.status === "connected"))await api(`/mailboxes/${m.id}/sync`,"POST");},"Tracked conversations synchronized.");
  return <>
    <div className="section-toolbar"><div className="tabs">{["open","unread","done","all"].map((f) => <button key={f} className={filter === f ? "selected" : ""} onClick={() => setFilter(f)}>{f}</button>)}</div><button hidden={!operate} className="button" disabled={busy || !operate || !s.mailboxes.length} onClick={() => void sync()}><RefreshCw size={15}/>Sync inbox</button></div>
    <p className="feature-help">Only tracked outreach and known enrolled contacts are synchronized. Email bodies are displayed as text; external images and attachments are not loaded. {s.outreachActions.filter((a) => a.status === "accepted").length} accepted by Gmail; delivery unconfirmed.</p>
    {!!s.mailboxes.find((m) => m.syncError) && <p className="feature-error" role="alert">{s.mailboxes.find((m) => m.syncError)?.syncError}</p>}
    <div className="inbox-layout"><section className="panel inbox-list"><label className="search-input"><Search size={16}/><input placeholder="Search conversations" aria-label="Search conversations" value={query} onChange={(e) => setQuery(e.target.value)}/></label>
      {!list.length ? <Empty>No conversations yet. Connect Gmail in Settings and enroll leads in an email sequence.</Empty> : list.map((c) => <button className={`conversation-item ${conversation?.id === c.id ? "active" : ""}`} key={c.id} onClick={() => setSelected(c.id)}><div><strong>{s.leads.find((l) => l.id === c.leadId)?.name}</strong>{c.unread && <span className="unread-dot" aria-label="Unread"/>}</div><p>{c.subject}</p><small>{stamp(c.updatedAt)}{c.simulated ? " · Demo" : ""}</small></button>)}
    </section><section className="panel conversation-pane">{!conversation ? <Empty>Select a conversation to read it.</Empty> : <>
      <div className="panel-header"><div><h2>{lead?.name}</h2><p>{conversation.subject}</p></div>{conversation.simulated && <span className="badge orange">Demo conversation</span>}</div>
      {operate && <div className="conversation-toolbar"><select aria-label="Assign conversation" value={conversation.assigneeId} disabled={busy} onChange={(e) => void action(() => api(`/conversations/${encodeURIComponent(conversation.id)}`,"PATCH",{assigneeId:e.target.value}),"Assignment saved.")}><option value="">Unassigned</option>{s.members.filter((m) => m.status === "active").map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select><button className="button" disabled={busy} onClick={() => void action(() => api(`/conversations/${encodeURIComponent(conversation.id)}`,"PATCH",{unread:false}),"Marked read.")}>Mark read</button><button className="button" disabled={busy} onClick={() => void action(() => api(`/conversations/${encodeURIComponent(conversation.id)}`,"PATCH",{status:conversation.status === "done" ? "open" : "done"}),"Conversation status saved.")}>{conversation.status === "done" ? "Reopen" : "Done"}</button></div>}
      <div className="conversation-messages">{messages.map((m) => <article className={`conversation-message ${m.direction}`} key={m.id}><div><strong>{m.direction === "inbound" ? m.from : "You"}</strong><small>{stamp(m.at)}</small></div><p className="message-text">{m.body}</p></article>)}</div>
      {pending ? <div className="reply-compose"><p>A reply is {pending.status}. Review or resolve it before creating another.</p>{canReview && <button className="button" onClick={review}>Open review queue<ChevronRight size={14}/></button>}</div> : operate && <div className="reply-compose"><label className="field"><span>Prepare a reply</span><textarea rows={4} maxLength={6000} value={reply} disabled={lead?.optedOut || busy} onChange={(e) => setReply(e.target.value)} placeholder={lead?.optedOut ? "This contact is opted out" : "Write a reply. It will go to review before sending."}/></label><button className="button primary" disabled={busy || reply.trim().length < 10 || lead?.optedOut} onClick={() => void action(() => api(`/conversations/${encodeURIComponent(conversation.id)}/reply`,"POST",{body:reply,expectedUpdatedAt:conversation.updatedAt,expectedMessageVersion:conversation.messageVersion || 1}),"Reply prepared. Approve the exact version in Review queue.").then((ok) => {if(ok){setReply("");review();}})}>Send to review</button></div>}
    </>}</section></div>
  </>;
}

export function SettingsExtensions({workspace,action,busy}:{workspace:Workspace;action:Action;busy:boolean}) {
  const {state:s,health:h,auth} = workspace, manage = usePermission("manage"), operate = usePermission("operate");
  const [config,setConfig] = useState<{configured:boolean;redirectUri:string}|null>(null), [clientId,setClientId] = useState(""), [clientSecret,setClientSecret] = useState("");
  useEffect(() => {if(manage)void api("/gmail/config").then(setConfig).catch(()=>{});},[manage]);
  const connect = () => action(async () => {const {url} = await api<{url:string}>("/gmail/connect","POST");location.assign(url);});
  return <div className="settings-extensions">
    <details className="panel settings-disclosure"><summary><span><Mail size={19}/><strong>Gmail & email outreach</strong></span><span className="muted">{s.mailboxes.length ? `${s.mailboxes.length} mailbox${s.mailboxes.length === 1 ? "" : "es"}` : "Not connected"}</span></summary><div className="feature-body"><p>Connect a Gmail or Google Workspace account. Only tracked lead conversations are copied into this shared workspace. Connecting does not enable sending.</p>
      {h.mode === "demo" && <div className="note"><ShieldCheck size={15}/><span>Demo mail simulates only. Connect Sheets before authorizing a real Gmail mailbox.</span></div>}
      {manage && <><details className="oauth-setup"><summary>Google OAuth setup</summary><p className="feature-help">Create a Google web OAuth client and enable Gmail API. Register this exact redirect URI:</p><code className="feature-code">{config?.redirectUri || `${location.origin}/api/gmail/callback`}</code><label className="field"><span>Client ID</span><input value={clientId} autoComplete="off" onChange={(e) => setClientId(e.target.value)}/></label><label className="field"><span>Client secret</span><input type="password" value={clientSecret} autoComplete="new-password" onChange={(e) => setClientSecret(e.target.value)}/></label><button className="button" disabled={busy || clientId.length < 10 || clientSecret.length < 10} onClick={() => void action(async () => {await api("/gmail/config","PUT",{clientId,clientSecret});setClientSecret("");setClientId("");setConfig(await api("/gmail/config"));},"Google OAuth configuration saved privately.")}>Save private configuration</button></details><button className="button primary" disabled={busy || h.mode === "demo" || !config?.configured} onClick={() => void connect()}>Connect Gmail<ExternalLink size={14}/></button></>}
      {s.mailboxes.map((m) => <div className="mailbox-settings" key={m.id}><div className="feature-list-row"><div><strong>{m.email}</strong><small>{m.provider === "demo" ? "Demo mailbox" : m.status.replaceAll("_"," ")}{m.syncedAt ? ` · Synced ${stamp(m.syncedAt)}` : ""}</small></div><span className={`badge ${m.sendingEnabled ? "green" : "neutral"}`}>{m.sendingEnabled ? "Sending enabled" : "Sending paused"}</span></div>{m.syncError && <p className="feature-error">{m.syncError}</p>}
        <div className="feature-actions">{manage && <><label className="field mailbox-budget"><span>Shared daily budget</span><input type="number" aria-label={`Daily budget for ${m.email}`} min={1} max={100} defaultValue={m.dailyBudget} key={m.dailyBudget} onBlur={(e) => {const value=Number(e.target.value);if(value!==m.dailyBudget)void action(() => api(`/mailboxes/${m.id}`,"PATCH",{sendingEnabled:m.sendingEnabled,dailyBudget:value}),"Mailbox budget saved.");}}/></label><button className="button" disabled={busy || m.status !== "connected"} onClick={() => void action(() => api(`/mailboxes/${m.id}`,"PATCH",{sendingEnabled:!m.sendingEnabled,dailyBudget:m.dailyBudget}),m.sendingEnabled ? "Sending paused." : "Sending enabled. Exact message approval is still required.")}>{m.sendingEnabled ? "Pause sending" : "Enable sending"}</button></>}{operate && <button className="button" disabled={busy || m.status !== "connected"} onClick={() => void action(() => api(`/mailboxes/${m.id}/sync`,"POST"),"Tracked conversations synced.")}>Sync</button>}{manage && m.provider !== "demo" && <button className="button danger-text" disabled={busy} onClick={() => void action(() => api(`/mailboxes/${m.id}/disconnect`,"POST"),"Mailbox disconnected; tokens removed from this server.")}>Disconnect</button>}</div></div>)}
      <p className="feature-help">Gmail API acceptance is recorded separately from recipient delivery. Opens are not tracked. Unknown send results stop for investigation.</p>
      {auth?.required && auth.user?.role === "owner" && <RecoveryMailbox mailboxes={s.mailboxes} action={action} busy={busy} />}
    </div></details>

  </div>;
}

function RecoveryMailbox({ mailboxes, action, busy }: { mailboxes: State["mailboxes"]; action: Action; busy: boolean }) {
  const [saved, setSaved] = useState<string | null | undefined>(undefined), [selected, setSelected] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    void api<{ mailboxId: string | null }>("/team/recovery-mailbox", "GET", undefined, controller.signal)
      .then(result => { setSaved(result.mailboxId); setSelected(result.mailboxId ?? ""); })
      .catch(cause => { if (!controller.signal.aborted) setError(cause.message); });
    return () => controller.abort();
  }, []);
  const connected = mailboxes.filter(m => m.provider === "gmail" && m.status === "connected");
  const unavailable = selected && !connected.some(m => m.id === selected);
  return <details className="oauth-setup"><summary>Password recovery email</summary>
    <p className="feature-help">Choose which connected Gmail mailbox sends reset codes to registered team email addresses. This setting is separate from outreach sending.</p>
    {error && <p className="feature-error" role="alert">{error}</p>}
    <label className="field"><span>Recovery sender</span><select disabled={saved === undefined || busy} value={selected} onChange={event => setSelected(event.target.value)}>
      <option value="">Recovery email off</option>
      {unavailable && <option value={selected} disabled>Previously selected mailbox is unavailable</option>}
      {connected.map(mailbox => <option key={mailbox.id} value={mailbox.id}>{mailbox.email}</option>)}
    </select></label>
    <button type="button" className="button" disabled={busy || saved === undefined || !!unavailable || selected === (saved ?? "")} onClick={() => void action(async () => {
      const result = await api<{ mailboxId: string | null }>("/team/recovery-mailbox", "PUT", { mailboxId: selected || null });
      setSaved(result.mailboxId);
    }, "Recovery email settings saved.")}>Save recovery sender</button>
  </details>;
}
