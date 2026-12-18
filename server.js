import app from './app.js';

const PORT = Number(process.env.PORT) || 3000;

app.listen(PORT, () => {
  console.log(`Museum & Art Gallery Catalog running at http://localhost:${PORT}`);
});
