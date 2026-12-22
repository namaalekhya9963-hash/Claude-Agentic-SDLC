# Reviewer Checklist

Complete this checklist before approving the pull request.

## 1. Requirements and Design
- [ ] Changes match the approved requirements.
- [ ] Architecture and design decisions are followed.
- [ ] No unapproved scope changes are included.
- [ ] Blocked tasks and open findings are disclosed.

## 2. Code Review
- [ ] Correctness: components behave as specified in requirements.md.
- [ ] Security: secrets are excluded and user input is validated.
- [ ] Error handling: API failures, missing files and empty repositories are handled.
- [ ] Test coverage: happy paths, Not Found and missing-field cases are covered.
- [ ] Code clarity: names are clear and logic is understandable.
- [ ] DRY: unnecessary duplicated logic is avoided.
- [ ] Dependency safety: dependencies are checked for known vulnerabilities.

## 3. Verification
- [ ] Unit and integration test evidence is reviewed.
- [ ] Final documentation content is checked for completeness and accuracy.
- [ ] GitHub Actions CI result is successful.
- [ ] CI warnings and known limitations are disclosed.
- [ ] No test result or approval is claimed without evidence.

## 4. Pull Request
- [ ] Summary explains what was built and why.
- [ ] Changes Made lists added and modified files with reasons.
- [ ] Test Evidence includes actual test output or CI link.
- [ ] Known Limitations are documented.
- [ ] Changelog entry is included where required.
- [ ] Required approvals are present before merge.

## Reviewer Decision

- [ ] Approved
- [ ] Changes requested
- [ ] Blocked pending clarification

Reviewer:
Date:
Comments: