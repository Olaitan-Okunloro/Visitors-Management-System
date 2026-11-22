export function notFound(req, res) {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.path}` });
}
export function errorHandler(error, req, res, next) {
  console.error(error);
  if (error?.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'A record with those details already exists.' });
  if (error?.name === 'ZodError') return res.status(400).json({ error: 'Validation failed.', details: error.issues });
  res.status(error.status || 500).json({ error: error.status ? error.message : 'An unexpected server error occurred.' });
}
