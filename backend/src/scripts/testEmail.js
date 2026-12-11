import 'dotenv/config';
import nodemailer from 'nodemailer';

const sender = (process.env.GMAIL_USER || '').trim();
const pass = (process.env.GMAIL_APP_PASSWORD || '').replace(/\s/g, '');
const recipient = (process.argv[2] || sender).trim();
const enabled = String(process.env.ENABLE_EMAIL_NOTIFICATIONS || '').trim().toLowerCase() === 'true';

console.log(`ENABLE_EMAIL_NOTIFICATIONS=${enabled}`);
console.log(`Sender (GMAIL_USER): ${sender || '(not set)'}`);
console.log(`Recipient (To):      ${recipient || '(not set)'}`);
if (!process.argv[2]) {
  console.log('Tip: Pass any email to test delivery to another account:');
  console.log('     npm.cmd --prefix backend run test:email -- target@gmail.com');
}

if (!sender || !pass) {
  console.error('GMAIL_USER or GMAIL_APP_PASSWORD missing from backend/.env');
  process.exit(1);
}

try {
  const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: sender,
      pass,
    },
  });

  console.log('Verifying connection to Gmail SMTP...');
  await transporter.verify();
  console.log('✓ Gmail SMTP connection verified successfully!');

  console.log(`Sending test notification email to ${recipient}...`);
  const info = await transporter.sendMail({
    from: `"FixIT – PDAS Notifications" <${sender}>`,
    to: recipient,
    subject: 'FixIT – Gmail Notifications Verified',
    text: 'Success! FixIT PDAS is connected to Gmail SMTP and ready to send workflow notifications.',
    html: "<div style='font-family:sans-serif;padding:20px;border-radius:8px;background:#f0fdf4;border:1px solid #86efac;color:#166534;'><h2>✓ FixIT Gmail Notifications Working</h2><p>Your Gmail App Password is valid and connected to FixIT PDAS.</p></div>",
  });

  console.log('✓ Email successfully sent! Message ID:', info.messageId);
} catch (error) {
  console.error('❌ Email test failed:', error.message);
  process.exitCode = 1;
}
