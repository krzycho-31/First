# Epic: Contract Risk Assessment

## Summary
Enable users to upload or paste a contract document and receive an automated risk assessment that flags high-risk clauses, suggests plain-language summaries, and assigns an overall risk score.

## Problem Statement
Legal and procurement teams spend significant time manually reviewing contracts for risk. This process is slow, inconsistent across reviewers, and often delayed due to resource constraints. Non-legal stakeholders (e.g. procurement managers, operations leads) cannot independently assess contract risk without legal support.

## Goals
- Reduce time-to-decision on contract review
- Surface risk consistently regardless of reviewer experience
- Allow non-legal users to self-serve a first-pass risk assessment

## Target Users
- **Procurement Manager** – needs a quick risk summary before escalating to legal
- **Legal Reviewer** – wants an AI-assisted first pass to focus their manual review
- **Operations Lead** – needs to understand key obligations and risk exposure before signing off

## Key Capabilities (high-level)
1. Upload a contract (PDF or DOCX) or paste raw text
2. Identify and highlight risky clauses (e.g. indemnity, liability caps, termination, IP ownership)
3. Provide a plain-language summary of each flagged clause
4. Assign an overall risk score (Low / Medium / High)
5. Allow users to accept, flag for review, or dismiss individual clause findings
6. Export a risk report (PDF summary)

## Out of Scope (initial)
- Multi-party redlining or negotiation workflows
- Integration with contract lifecycle management (CLM) systems
- Legal advice or jurisdiction-specific legal interpretation

## Success Metrics
- 70% of beta users complete a full risk assessment without requesting help
- Average time to first risk assessment result < 60 seconds for documents up to 20 pages
- Risk score consistency ≥ 85% across identical documents submitted by different users

## Open Questions
- What risk categories should be covered in v1?
- Should users be able to customise which clause types are flagged?
- Is there a required audit trail for actions taken on findings (accept / flag / dismiss)?
