<img width="540" height="540" alt="ayo" src="https://github.com/user-attachments/assets/d1b3bfdd-f267-49c0-ab6c-769645f5cefa" />

## Investigation persistence

Each completed collector job saves its new entities and relations in one IndexedDB transaction. This keeps partial results available if an investigation is interrupted. Graph refreshes are throttled to at most once every 200 ms; the final save writes the summary and audit entry once.
