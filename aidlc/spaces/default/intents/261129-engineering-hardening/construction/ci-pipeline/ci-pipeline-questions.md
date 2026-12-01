# CI Pipeline — Questions

The person asked on 2026-12-01 to continue to the end without being asked, always with the recommended option. Every answer below comes from what they had already decided in Practices Discovery; nothing new was chosen for them.

## Q1. Which CI tool is used?

A. GitHub Actions on `windows-latest` with Node 24 (recommended)
B. Another service
X. Other (please specify)

[Answer]: A. GitHub Actions on `windows-latest` with Node 24 (recommended) — team practices, Deployment (Q7)

## Q2. What is the branch strategy?

A. GitHub Flow: short-lived branches, pull requests to `main`, squash-merge (recommended)
B. Commits straight to `main`
X. Other (please specify)

[Answer]: A. GitHub Flow: short-lived branches, pull requests to `main`, squash-merge (recommended) — team practices, Way of Working (Q1)

## Q3. Which gates are required before a merge?

A. Install, type check, style check, format check, tests with coverage (no minimum) and build; the security audit only warns; click-through tests stay manual (recommended)
B. Also a coverage minimum or the click-through tests
X. Other (please specify)

[Answer]: A. Install, type check, style check, format check, tests with coverage (no minimum) and build; the security audit only warns; click-through tests stay manual (recommended) — team practices (Q5, Q6, Q7)

## Q4. Where are the built files kept?

A. Nowhere in CI: the installer is built and published by hand on GitHub Releases (recommended)
B. An artifact repository
X. Other (please specify)

[Answer]: A. Nowhere in CI: the installer is built and published by hand on GitHub Releases (recommended) — team practices, Deployment (Q8)
