const axios = require('axios');

async function moderateText(text) {
  try {
    const response = await axios.post(
      'https://api.openai.com/v1/moderations',
      { input: text },
      {
        headers: {
          Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
          'Content-Type': 'application/json',
        },
      }
    );
    const result = response.data.results[0];
    return !result.flagged;
  } catch (err) {
    console.error('Moderation API error:', err.message);
    // Fail open — don't block messages if moderation API is down
    return true;
  }
}

module.exports = { moderateText };
