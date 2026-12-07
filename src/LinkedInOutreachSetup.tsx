import { ExternalLink } from "lucide-react";
import { LinkedInSetupLink } from "./LinkedInSetupLink";

export function LinkedInOutreachSetup({ manage }: { manage: boolean }) {
  return <details className="oauth-setup">
    <summary>Set up live LinkedIn outreach</summary>
    <p className="feature-help">Live connection requests and private messages require LinkedIn partner approval for your developer app. Your current connection lets BREKTRA identify your LinkedIn account.</p>
    {manage ? <>
      <ol>
        <li>Open your team’s developer app and check its Products and Auth tabs for the access LinkedIn has granted.</li>
        <li>Ask your LinkedIn partner contact or developer support how to apply for the Invitations and Messages APIs for this app. Describe how you plan to send invitations, check acceptances, and let members send reviewed messages.</li>
        <li>Ask LinkedIn to confirm the approved permissions, how to identify recipients, and whether you can read replies. Share the approved capabilities and test requirements with the BREKTRA maintainer so the integration can be configured and verified.</li>
      </ol>
      <LinkedInSetupLink section="Products" />
    </> : <p className="feature-help">Ask your BREKTRA administrator to check partner access for the team’s LinkedIn developer app.</p>}
    <p className="feature-help">LinkedIn requires the account holder to choose to send each message when it goes out. Scheduled LinkedIn messages are unavailable through this API.</p>
    <a className="button" href="https://learn.microsoft.com/en-us/linkedin/shared/integrations/communications/overview" target="_blank" rel="noreferrer">LinkedIn Communication APIs <ExternalLink size={14}/></a>
  </details>;
}
