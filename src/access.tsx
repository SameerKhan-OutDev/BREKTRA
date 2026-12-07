import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode, type FormEvent, type ComponentProps } from "react";
import { ArrowLeft, Eye, EyeOff, KeyRound, Loader2, Mail, ShieldCheck } from "lucide-react";
import type { AuthStatus, TeamRole, Permission } from "../shared/outreach";
import { usernameHelp, usernamePattern } from "../shared/username";
import { AccessAppearance } from "./Personalization";
import { BrandLogo } from "./BrandLogo";
import "./access.css";
import { permits } from "../shared/outreach";
export type Action = (fn: () => Promise<unknown>, message?: string) => Promise<boolean>;
export const RoleContext = createContext<TeamRole>("owner");
export const usePermission = (permission: Permission) => permits(useContext(RoleContext), permission);
export async function featureApi<T = any>(path: string, method = "GET", body?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`/api${path}`, { method, signal, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const result = await response.json();
  if (response.status === 401 && path !== "/auth/login") window.dispatchEvent(new Event("brektra-signin"));
  if (!response.ok) throw new Error(result.error || "The operation failed.");
  return result;
}
function PasswordField({ label, ...props }: ComponentProps<"input"> & { label: string }) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;
  return <div className="field">
    <label htmlFor={id}>{label}</label>
    <div className="access-password">
      <input {...props} id={id} type={visible ? "text" : "password"} autoCapitalize="none" spellCheck={false} />
      <button type="button" className="icon-button" aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
        aria-controls={id} onClick={() => setVisible(value => !value)}><Icon size={18} aria-hidden="true" /></button>
    </div>
  </div>;
}
export function AccessGate({ children }: { children: (auth: AuthStatus) => ReactNode }) {
  const [auth, setAuth] = useState<AuthStatus | null>(null), [error, setError] = useState("");
  const [register, setRegister] = useState<boolean | null>(null), [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState(""), [password, setPassword] = useState(""), [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false), [invitation, setInvitation] = useState(() => location.hash.startsWith("#join=") ? location.hash.slice(6) : "");
  const [recovering, setRecovering] = useState(false), [notice, setNotice] = useState("");
  const signInInput = useRef<HTMLInputElement>(null), focusSignIn = useRef(false);
  const refresh = () => featureApi<AuthStatus>("/auth/status").then(setAuth).catch((e) => setError(e.message));
  useEffect(() => { void refresh(); const handler = () => { setAuth(null); void refresh(); }; window.addEventListener("brektra-signin", handler); return () => window.removeEventListener("brektra-signin", handler); }, []);
  useEffect(() => {
    if (!recovering && focusSignIn.current && signInInput.current) {
      signInInput.current.focus(); focusSignIn.current = false;
    }
  }, [recovering]);
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      if (!invitation && (register ?? auth?.setupRequired)) {
        if (password !== confirm) throw new Error("The passwords do not match.");
        const result = await featureApi<{pending:boolean}>("/auth/register", "POST", {name,email,username,password});
        setRegister(false); setPassword(""); setConfirm(""); await refresh();
        setError(result.pending ? "Registration received. An administrator must approve your account before you can sign in." : "Administrator created. Sign in to continue.");
      } else if (invitation) {
        if (password !== confirm) throw new Error("The passwords do not match.");
        await featureApi("/auth/accept", "POST", { token: invitation, password, username });
        setInvitation(""); setPassword(""); setConfirm(""); history.replaceState(null, "", location.pathname);
        setError("Invitation accepted. Sign in using your username or the email address that was invited.");
      } else { await featureApi("/auth/login", "POST", { identifier: email, password }); setPassword(""); await refresh(); }
    } catch (e) { setError(e instanceof Error ? e.message : "Sign-in failed."); }
    finally { setBusy(false); }
  };
  const switchMode = (value: boolean) => { setRegister(value); setError(""); setNotice(""); setPassword(""); setConfirm(""); };
  if (auth?.authenticated && !invitation) return <RoleContext.Provider value={auth.user!.role}>{children(auth)}</RoleContext.Provider>;
  if (recovering) return <PasswordRecovery initialEmail={email} close={(completedEmail) => {
    switchMode(false);
    if (completedEmail !== undefined) {
      if (completedEmail) setEmail(completedEmail);
      setNotice("Password updated. Sign in with your new password.");
    }
    focusSignIn.current = true; setRecovering(false);
  }} />;
  const creating = !invitation && (register ?? auth?.setupRequired);
  return <main className="access-screen"><form className="panel access-card" onSubmit={(e) => void submit(e)}>
    <AccessAppearance />
    <BrandLogo /><h1>{invitation ? "Join your workspace" : creating ? auth?.setupRequired ? "Create your administrator account" : "Register for BREKTRA" : "Sign in to BREKTRA"}</h1>
    <p>{auth?.hosted ? "Your team's shared workspace. One coordinated runner." : "Access your workspace securely."}</p>
    {auth?.demo && <p className="feature-help">Your registration is remembered on this installation. Demo messages and CRM changes reset on restart; connect Sheets for a lasting workspace.</p>}
    {auth?.setupRequired && !auth.canSetup && <p role="status">Ask the host to create the first administrator account on the computer running BREKTRA.</p>}
    {auth?.workspaceUnavailable && <p role="status">This workspace could not load its accounts. Ask the host to check the workspace connection before signing in.</p>}
    {creating && !auth?.setupRequired && <p>New accounts start with no access. Your administrator approves your account and assigns your role.</p>}
    {error && <p className="feature-error" role="alert">{error}</p>}
    {notice && <p className="access-notice" role="status">{notice}</p>}
    {auth && !invitation && <div className={`access-modes ${creating ? "is-register" : ""}`} aria-label="Account access">
      <span aria-hidden="true"/><button type="button" aria-pressed={!creating} disabled={busy} onClick={() => switchMode(false)}>Sign in</button>
      <button type="button" aria-pressed={!!creating} disabled={busy || auth.workspaceUnavailable} onClick={() => switchMode(true)}>Register</button>
    </div>}
    {!auth ? <Loader2 className="spin" aria-label="Checking workspace access" /> : <div className="access-fields" key={invitation ? "invite" : creating ? "register" : "login"}>
      {creating && <label className="field"><span>Name</span><input required minLength={2} maxLength={100} autoComplete="name" value={name} onChange={e => setName(e.target.value)}/></label>}
      {(creating || invitation) && <label className="field"><span>Username</span><input required minLength={3} maxLength={30} pattern={usernamePattern.source} title={usernameHelp} autoComplete="username" autoCapitalize="none" spellCheck={false} value={username} onChange={e => setUsername(e.target.value)} /><small>{usernameHelp}</small></label>}
      {!invitation && <label className="field"><span>{creating ? "Email" : "Username or email"}</span><input ref={creating ? undefined : signInInput} type={creating ? "email" : "text"} autoCapitalize="none" spellCheck={false} autoComplete={creating ? "email" : "username"} required value={email} onChange={(e) => setEmail(e.target.value)} /></label>}
      <PasswordField label={invitation || creating ? "Choose a password (12+ characters)" : "Password"} autoComplete={invitation || creating ? "new-password" : "current-password"} required minLength={invitation || creating ? 12 : 1} maxLength={200} value={password} onChange={event => setPassword(event.target.value)} />
      {(invitation || creating) && <PasswordField label="Confirm password" autoComplete="new-password" required maxLength={200} value={confirm} onChange={event => setConfirm(event.target.value)} />}
      <button className="button primary" disabled={busy || auth.workspaceUnavailable || (!!creating && !!auth.setupRequired && !auth.canSetup)}>{busy ? <Loader2 size={16} className="spin" /> : <ShieldCheck size={16} />}{invitation ? "Accept invitation" : creating ? "Create account" : "Sign in"}</button>
      {!invitation && <div className="access-links">
        <button type="button" className="text-button" disabled={busy || auth.workspaceUnavailable} onClick={() => switchMode(!creating)}>{creating ? "Already have an account? Sign in" : "New here? Register"}</button>
        {!auth.setupRequired && <button type="button" className="text-button" disabled={busy} onClick={() => { switchMode(false); setRecovering(true); }}>Forgot password?</button>}
      </div>}
    </div>}
  </form></main>;
}

function PasswordRecovery({ initialEmail, close }: { initialEmail: string; close: (completedEmail?: string) => void }) {
  const [email, setEmail] = useState(initialEmail.includes("@") ? initialEmail : "");
  const [emailAvailable, setEmailAvailable] = useState<"checking" | "available" | "unavailable" | "failed">("checking");
  const [step, setStep] = useState<"request" | "reset">("request");
  const [code, setCode] = useState(""), [password, setPassword] = useState(""), [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [requested, setRequested] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null), codeInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    heading.current?.focus();
    const controller = new AbortController();
    void featureApi<{emailAvailable: boolean}>("/auth/password-recovery", "GET", undefined, controller.signal)
      .then(result => setEmailAvailable(result.emailAvailable ? "available" : "unavailable"))
      .catch(() => { if (!controller.signal.aborted) setEmailAvailable("failed"); });
    return () => controller.abort();
  }, []);
  useEffect(() => { if (step === "reset") codeInput.current?.focus(); }, [step]);
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError("");
    try {
      if (step === "request") {
        await featureApi("/auth/password-recovery/request", "POST", { email });
        setRequested(true); setStep("reset");
      } else {
        if (password !== confirm) throw new Error("The passwords do not match.");
        await featureApi("/auth/password-recovery/reset", "POST", { code: code.trim(), password });
        close(requested ? email : "");
      }
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Password recovery failed. Try again."); }
    finally { setBusy(false); }
  };
  return <main className="access-screen"><form className="panel access-card access-recovery" onSubmit={event => void submit(event)}>
    <AccessAppearance />
    <BrandLogo />
    <div className="access-recovery-heading"><span><KeyRound size={17} aria-hidden="true" /> Account recovery</span>
      <h1 ref={heading} tabIndex={-1}>{step === "request" ? "Reset your password" : "Choose a new password"}</h1>
    </div>
    <div className="access-fields" key={step}>
      {error && <p className="feature-error" role="alert">{error}</p>}
      {step === "request" ? <>
        {emailAvailable === "checking" && <p className="feature-help" role="status">Checking recovery options…</p>}
        {emailAvailable === "failed" && <p className="feature-help" role="status">Could not check recovery email. You can still enter a reset code.</p>}
        {emailAvailable === "unavailable" && <p className="feature-help">Ask your workspace administrator for a reset code. If you’re the workspace owner and can’t sign in, ask the person who runs the BREKTRA server to recover your account.</p>}
        {emailAvailable === "available" && <>
          <p className="feature-help">Enter the email address registered with this workspace to request a one-time code.</p>
          <label className="field"><span>Workspace email</span><input type="email" autoComplete="email" maxLength={320} required value={email} onChange={event => setEmail(event.target.value)} /></label>
          <button className="button primary" disabled={busy}>{busy ? <Loader2 size={16} className="spin" /> : <Mail size={16} />}Email a reset code</button>
        </>}
      </> : <>
        {requested && <p className="access-notice" role="status">If the email belongs to an active account and delivery is available, a code will arrive shortly. Check your spam folder or ask an administrator for a code.</p>}
        <p className="feature-help">Paste the code from your email or administrator. Codes can be used once and expire after 15 minutes.</p>
        <label className="field"><span>Reset code</span><input ref={codeInput} required autoComplete="one-time-code" autoCapitalize="none" spellCheck={false} value={code} onChange={event => setCode(event.target.value)} /></label>
        <PasswordField label="New password (12+ characters)" required autoComplete="new-password" minLength={12} maxLength={200} value={password} onChange={event => setPassword(event.target.value)} />
        <PasswordField label="Confirm new password" required autoComplete="new-password" minLength={12} maxLength={200} value={confirm} onChange={event => setConfirm(event.target.value)} />
        <button className="button primary" disabled={busy}>{busy ? <Loader2 size={16} className="spin" /> : <ShieldCheck size={16} />}Reset password</button>
      </>}
    </div>
    <div className="access-links">
      <button type="button" className="text-button" disabled={busy} onClick={() => close()}><ArrowLeft size={14} /> Back to sign in</button>
      {step === "request" ? <button type="button" className="text-button" disabled={busy} onClick={() => { setError(""); setStep("reset"); }}>I have a reset code</button>
        : <button type="button" className="text-button" disabled={busy} onClick={() => { setError(""); setCode(""); setPassword(""); setConfirm(""); setRequested(false); setStep("request"); }}>{emailAvailable === "available" ? "Request a code" : "Recovery options"}</button>}
    </div>
  </form></main>;
}
