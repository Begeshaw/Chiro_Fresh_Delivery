/**
 * Returns service status so the frontend and uptime monitors can verify the API.
 */
export function getHealth(req, res) {
  res.status(200).json({
    status: 'ok',
    service: 'Chiro Fresh Delivery API',
    city: 'Chiro City, Ethiopia',
    timestamp: new Date().toISOString(),
  });
}
