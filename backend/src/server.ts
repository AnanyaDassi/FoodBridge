import "./env.js"; // must be first: loads backend/.env
import { createApp } from "./app.js";

const port = Number(process.env.PORT ?? 3000);

createApp().listen(port, () => {
  console.log(`FoodBridge API listening on http://localhost:${port}`);
});
