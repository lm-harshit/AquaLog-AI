# Rule-based risk score

Each asset is evaluated independently using a reference clock and the latest settings. The Predictor signature in backend/risk.ts is the replacement point for future calibrated predictors.

| Factor | Initial weight | Normalized input, capped at one |
| --- | ---: | --- |
| History | 25 | Number of complaints in 90 days divided by five |
| Active | 25 | Highest unresolved priority, 0.25 to 1, or latest inspection floor of 0.5 for attention and 1 for critical |
| Rain | 20 | Campus daily rain in mm divided by configured threshold, initially 25 |
| Overdue | 15 | Positive overdue days divided by inspection interval |
| Recurrence | 15 | Largest same-category count in 90 days minus one, floored at zero and divided by three |

Multiply the sum of weighted inputs by 100, divide by included weights, and round. Missing rain or cache older than six hours excludes its weight. With history 0.4, active 1, overdue 0 and recurrence 1/3 and no rain, the result is 50. The bands are low 0–24, moderate 25–49, high 50–74, critical 75–100. High and critical assets merit earlier inspection. An advisory couples high risk with threshold rainfall. It does not guarantee flooding.

Health is a separate operational label. A critical inspection or unresolved critical complaint wins. Other open issues produce Needs Attention. Otherwise the most recent inspection stands. Campus health is the share of active assets marked Good. Forecast source is [Open-Meteo](https://open-meteo.com/en/docs).
