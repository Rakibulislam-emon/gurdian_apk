const dev = "d4aaf95b-05ab-4551-87bd-bcc3d44acdf9";
const cmd = "d35ba84c-f3ca-4ff3-a894-aaa5ba54cff5";
const n = await fetch("http://127.0.0.1:3000/api/notify", { method: "POST", headers: {"Content-Type":"application/json"}, body: JSON.stringify({ deviceId: dev, type: "alert", commandId: cmd }) });
console.log("notify:", n.status, (await n.text()).slice(0,300));
