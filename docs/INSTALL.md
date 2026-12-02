# Installation & operations guide

## 1. Host the toolkit (HTTPS)

The bookmarklet loads `loader.js` and the versioned bundle from a hosted URL. Any static HTTPS host works.

### GitHub Pages (included)
1. Repository **Settings → Pages → Build and deployment → Source: GitHub Actions**.
2. Merge to `main` (or run the *Build, test & deploy* workflow manually).
3. The install page is published at `https://<owner>.github.io/<repo>/`.

### Any other host (intranet, Azure Static Web Apps, S3, IIS …)
```bash
npm ci && npm run build
# upload the contents of dist/ — keep the folder structure
```
Recommended cache headers: `loader.js`, `version.json`, `index.html` → `no-cache`; `toolkit/toolkit.*.*.js` → immutable (hashed file names).

## 2. Install the bookmarklet (technicians)

1. Open the install page.
2. **Step 1:** enter your instance host, e.g. `yourcompany.service-now.com` (exact host = no prompt; `*.service-now.com` = one-time authorisation prompt).
3. **Step 2:** drag **ITSM Toolkit** to the bookmarks bar (`Ctrl+Shift+B` shows the bar).

Manual install (Edge): `Ctrl+Shift+O` → *Favorites bar* → *⋯ → Add favorite* → name *ITSM Toolkit*, URL = copied code.
Manual install (Chrome): `Ctrl+Shift+O` → *Bookmarks bar* → *⋮ → Add new bookmark* → name *ITSM Toolkit*, URL = copied code.

Updates are automatic: `loader.js` is fetched fresh on every click and loads the newest bundle.
Settings → About has *Check for updates* and *Reload latest version*. If the bookmarklet protocol changes,
the header shows “Bookmarklet update available” — reinstall it from the install page.

## 3. First run on a real instance

1. Open an existing incident (classic `incident.do`, Next Experience, or Service Operations Workspace).
2. Click the bookmark. Authorise the instance if asked.
3. Check the **Ticket** tab. Each field shows where it came from (GlideForm / REST / DOM / User record).
4. If a field is missing: **Settings → Field mapping**, add your column name (e.g. `u_affected_user`) and press *Test (rescan)*.
5. **Settings → About → Copy diagnostics** produces a report without ticket content for support.

### Testing without a company instance
Request a free **Personal Developer Instance** at developer.servicenow.com, add `devXXXXX.service-now.com` as domain and open any demo incident.

## 4. ServiceNow admin notes

| Topic | Details |
|---|---|
| REST API | Read-only `GET /api/now/table/...` on `incident` (or the ticket table), `sys_user`, `task_sla`, `kb_knowledge`, `alm_hardware`, `cmdb_ci*`, authenticated with the user's session (`X-UserToken: g_ck`). If your instance restricts REST to the `snc_platform_rest_api_access` role, the toolkit falls back to on-page data (GlideForm + DOM selectors). |
| Content-Security-Policy | If the instance blocks scripts from the toolkit host, create a **UI Script** (System UI → UI Scripts; Global) with the contents of `toolkit/toolkit.latest.js` and enter its name in the install page's *Advanced (CSP)* field. The bookmarklet then loads `/<name>.jsdbx` from the instance itself. |
| Writes | The toolkit never calls a write API. Insertion sets journal fields on the open form only; the agent saves. |
| External AI | Off by default. When enabled by the user (with consent and their API key), requests go from the browser to `api.anthropic.com` (or a configured gateway). The instance CSP `connect-src` may need to allow it. |

## 5. Field mapping reference

| Toolkit field | Default ServiceNow columns tried (in order) |
|---|---|
| Affected user | `u_affected_user`, `u_affected_end_user`, `u_end_user`, `caller_id`, `requested_for` |
| Caller | `caller_id`, `requested_for`, `opened_by` |
| Phone | `u_phone_number`, `u_contact_number`, `u_callback_number`, `u_phone`, `u_telephone`, then user `mobile_phone` / `phone` |
| Email | `u_email`, `u_contact_email`, then user `email` |
| Configuration item | `cmdb_ci`, `u_configuration_item` |
| Status | `state`, `incident_state` |
| Others | `priority`, `impact`, `urgency`, `assignment_group`, `assigned_to`, `short_description`, `description`, `work_notes`, `comments` |

DOM fallback selectors support `{table}` placeholders and search through open shadow roots.
Journal insertion selectors (Workspace) are under *Settings → ServiceNow → Journal field selectors*.

## 6. Template JSON format

The toolkit starts with **no templates**. Import your own file via *Templates → Import templates*. A complete example with 16 templates is in [`docs/example-templates.json`](example-templates.json).

```json
{
  "templates": [
    {
      "name": "VPN connectivity",
      "category": "Network",
      "favorite": true,
      "workNotes": "Troubleshot VPN with {{user_name}} via {{contact_method}}.",
      "commentNl": "We hebben samen met u uw VPN-verbinding gecontroleerd.",
      "commentEn": "We have checked your VPN connection together with you.",
      "tags": ["vpn"]
    }
  ]
}
```
Categories: Hardware, Software, Network, Appointments, Pending, Escalation, Resolution.

## 7. Hardware Form Generator

### Install the button (Chrome / Edge)
1. Open the install page and fill in your ServiceNow address (step 1).
2. Show the bookmarks/favorites bar: **Ctrl + Shift + B**.
3. Drag the black **Odido Hardware Form** button onto the bar.
   *Can't drag?* Click **Copy Hardware Form code**, then in Edge: Ctrl + Shift + O → *Favorites bar* → ⋯ → *Add favorite*;
   in Chrome: Ctrl + Shift + O → *Bookmarks bar* → ⋮ → *Add new bookmark*. Name it *Odido Hardware Form* and paste the code as URL.

### Use it (≈10 seconds)
1. Open a user, incident, request item, catalog task or asset in ServiceNow.
2. Click **Odido Hardware Form** in the favorites bar — the form opens already filled in.
3. Check the details, choose **Joiner / Leaver / Swap Defect / Swap Upgrade**, tick the hardware.
4. Click **Generate PDF**. The file `FULL NAME - LAPTOP.pdf` (e.g. `Peter Janse - OLT-753X362.pdf`) is downloaded.

### Where the data comes from
| Form field | Source (first match wins) |
|---|---|
| Employee | Record's affected user / requested for / opened for / caller; a `sys_user` record itself; an asset's *assigned to*; a catalog task's requested item |
| ID | `sys_user.employee_number`, otherwise `sys_user.user_name` |
| E-mail / Phone | `sys_user.email` / `mobile_phone` or `phone` |
| ServiceNow reference | The record number (page title as fallback) |
| Current device | The ticket's CI when it is a computer, otherwise the employee's assigned computer (`cmdb_ci_computer`, `alm_hardware`) |
| New device | `u_new_device`-style fields when present; otherwise typed or picked from the device list |

When the REST API is not available, the toolkit reads the open form and the page's field labels (e.g. *Requested for*, *E-mail*).
Nothing is ever guessed: missing values stay empty and are marked *Not found*. A PDF can only be generated with a name and a form type.

### Appearance
*Form appearance* lets you switch between **Dark** (like the original) and **Light** (printer friendly) and upload the official Odido logo
(PNG/JPG/SVG, max 400 KB, stored in this browser only). The fixed document texts (agreement and articles) are in
`src/toolkit/core/hardware/model.ts` (`DOC`).

## 8. Web version (when bookmarks are blocked)

Some organisations block bookmark scripts (`javascript:` bookmarks) by browser policy — clicking the bookmark then does nothing.
Use the web version instead: **`https://<your host>/app.html`** (link on the install page). It is a normal website, so you
can add it to your favorites with **Ctrl + D**. `app.html?section=hardware` opens Hardware Forms directly.
`app.html` and `hardware.html` show only the Hardware Form (no other sections or side menu; the language switch and
settings are in the header). The full toolkit with all sections is at **`https://<your host>/toolkit.html`**.

A normal website cannot read your ServiceNow tab, so data comes in through ServiceNow's built-in **XML export**,
which works with your normal login (many instances, including Odido's, reject the REST API in a browser tab with
"User is not authenticated"):

1. In ServiceNow, open the ticket or user and copy the address (click the address bar, Ctrl + C).
2. In the toolkit click **Paste from ServiceNow**, paste the address and click **Download from ServiceNow**.
   ServiceNow gives you a small `.xml` file (`<table>_list.do?XML&sysparm_query=sys_id=…`).
3. Drag that file into the box (or *Choose file*, or open it and paste its text). Click **Fill in**.
4. For a ticket, click **Download employee details** once more for the email and ID.
5. (Hardware Forms, optional) **Download devices** fills in the employee's current computer.

Fallback: select the whole ServiceNow page (Ctrl + A), copy and paste it — the toolkit reads the labels it recognises.
Work notes and customer replies are copied out with **Copy work notes / Copy customer reply** and pasted into the ticket.
Nothing is ever saved in ServiceNow by the toolkit.

### Laptop list from SharePoint (Odido CMDB-Laptops)
Odido keeps laptops in a SharePoint list. In **Hardware Forms → Devices**, load it once:
SharePoint list → **Export → Export to CSV** → drag the file into the toolkit. From then on the employee's laptop
(and a missing employee ID, when matched by email) is filled in automatically — matched by ID, then email, then full
name, laptops "In use" first. The list stays in this browser only; the toolkit reminds you when it is older than 7 days.
Optionally paste the SharePoint list address to get an *Open the list in SharePoint* button.
