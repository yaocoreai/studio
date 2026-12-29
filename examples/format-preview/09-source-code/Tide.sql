SELECT station, MAX(height) AS peak
FROM tides
GROUP BY station;
