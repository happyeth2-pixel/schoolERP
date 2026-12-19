# School ERP documentation

| Document | For | File |
|---|---|---|
| Developer documentation | Developers, DevOps, QA | [developer/School_ERP_Developer_Documentation.pdf](developer/School_ERP_Developer_Documentation.pdf) |
| User guide | Parents, teachers, office staff, owners | [user-manual/School_ERP_User_Guide.pdf](user-manual/School_ERP_User_Guide.pdf) |

The developer documentation covers architecture, functional and non-functional requirements, the use-case model, class diagrams, ERDs, normalization (UNF to 3NF/BCNF), activity, sequence and state diagrams, security, localization, deployment and testing.

## Rebuilding the PDFs

Sources are HTML in `*/src/`; diagrams are Mermaid (loaded from a CDN while rendering).

```bash
# developer documentation
python docs/shared/render_pdf.py docs/developer/src/developer.html docs/developer/School_ERP_Developer_Documentation.pdf "School ERP — Developer Documentation"

# user guide: refresh screenshots from the demo school first
bash scripts/usability/prepare-session.sh
DB_CONNECTION=sqlite DB_DATABASE=$PWD/storage/app/usability/session.sqlite SESSION_DRIVER=file CACHE_STORE=file php artisan serve --port=8011 &
python docs/user-manual/src/capture.py
python docs/shared/render_pdf.py docs/user-manual/src/manual.html docs/user-manual/School_ERP_User_Guide.pdf "School ERP — User Guide"
```
