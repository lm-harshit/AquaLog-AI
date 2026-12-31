# Next steps after a campus pilot

- Replace demo geography with institution-approved field coordinates and a surveyed boundary. Add a reviewed map change history.
- Collect verified outcomes before comparing any trained predictor with the rule-based baseline. Evaluate false alarms and calibration on a separate time period.
- If hardware is introduced later, add an authenticated ingestion service and separate timestamped observations. Validate device identity, units and sensor calibration before presenting measured data.
- For larger deployments, add server-side pagination, aggregation and map bounding boxes. Use a transactional outbox, shared Socket.IO adapter and distributed rate limits before adding instances.
- Add automatic retention rules for abandoned photos, scheduled restore drills, field consent review, translated forms and native mobile camera testing.
- Evaluate optional semantic duplicate matching against human-reviewed pairs. Keep reporter choice and privacy protections.
