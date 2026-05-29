const http = require('http');

http.get('http://localhost:9222/json', (res) => {
  let data = '';
  res.on('data', (chunk) => { data += chunk; });
  res.on('end', () => {
    try {
      const tabs = JSON.parse(data);
      console.log('Open Tabs found:', JSON.stringify(tabs, null, 2));
    } catch (e) {
      console.error('Failed to parse tab JSON:', e.message);
      console.log('Raw output:', data);
    }
  });
}).on('error', (err) => {
  console.error('Error connecting to remote debugging port:', err.message);
});
