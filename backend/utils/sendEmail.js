// utils/sendEmail.js — Branded Brevo Email OTP Template + Dev Fallback

const ROLE_LABELS = {
    student: 'Student',
    teacher: 'Faculty / Teacher',
    finance: 'Finance Officer',
    librarian: 'Chief Librarian',
    transport_incharge: 'Transport Incharge',
    driver: 'Bus Driver',
    admin: 'School Admin',
    superadmin: 'Super Admin'
};

const sendOTPEmail = async ({
    toEmail,
    userName,
    otp,
    role,
    loginId = '',
    accountId = '',
    schoolName = '',
    schoolLogo = ''
}) => {
    const apiKey = (process.env.BREVO_API_KEY || '').trim();
    const senderEmail = (process.env.BREVO_SENDER_EMAIL || '').trim();
    const senderName = (process.env.BREVO_SENDER_NAME || 'EduFlowAI').trim();
    // const fallbackLogo = (process.env.APP_LOGO_URL || '').trim();

    // // Email clients sirf live https:// URL hi load karte hain
    // const resolvedLogo = (schoolLogo && schoolLogo.startsWith('http'))
    //     ? schoolLogo
    //     : (fallbackLogo.startsWith('http') ? fallbackLogo : '');

    const roleLabel = ROLE_LABELS[(role || '').toLowerCase()] || 'Member';
    const displaySchool = schoolName || 'EduFlowAI Campus Portal';
    const requestTime = new Date().toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true
    });

    // Local Testing Fallback (jab tak Brevo API key .env mein na dali ho)
    if (!apiKey || !senderEmail) {
        console.log(`
========================================
📧 DEV MODE — EMAIL OTP (NO API KEY SET)
========================================
🏫 School: ${displaySchool}
👤 User: ${userName} (${roleLabel})
🆔 Login ID: ${loginId || 'N/A'} | ID: ${accountId || 'N/A'}
📨 Target Gmail: ${toEmail}
🕒 Time: ${requestTime} IST
🔑 RESET OTP: ${otp} (Valid 10 mins)
========================================
        `);
        return { sent: true, devMode: true };
    }

    const logoBlock = '';

    const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
</head>
<body style="margin:0; padding:0; background-color:#F1F5F9; font-family:'Segoe UI', Arial, sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#F1F5F9; padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px; background-color:#FFFFFF; border-radius:24px; overflow:hidden; border:1px solid #E2E8F0; box-shadow:0 8px 24px rgba(15,23,42,0.06);">
          
          <!-- TOP BRAND HEADER -->
          <tr>
            <td style="background:linear-gradient(135deg, #42A5F5 0%, #1E88E5 100%); background-color:#42A5F5; padding:30px 24px; text-align:center; color:#FFFFFF;">
              ${logoBlock}
              <h1 style="margin:0; font-size:22px; font-weight:800; letter-spacing:0.3px; color:#FFFFFF;">${senderName}</h1>
              <p style="margin:6px 0 0; font-size:12px; font-weight:600; color:#DBEAFE; letter-spacing:1.2px; text-transform:uppercase;">
                ${displaySchool}
              </p>
            </td>
          </tr>

          <!-- MAIN BODY -->
          <tr>
            <td style="padding:28px 26px 22px;">
              <p style="margin:0 0 8px; font-size:16px; font-weight:700; color:#0F172A;">
                Namaste ${userName || 'User'},
              </p>
              <p style="margin:0 0 22px; font-size:14px; line-height:1.65; color:#475569;">
                We received a request to reset the password for your <strong>${senderName}</strong> account. Enter the 6-digit verification code below on the app or website to set a new password:
              </p>

              <!-- OTP BOX -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:22px;">
                <tr>
                  <td style="background-color:#EFF6FF; border:2px dashed #42A5F5; border-radius:16px; padding:20px 16px; text-align:center;">
                    <div style="font-size:11px; font-weight:700; color:#2563EB; text-transform:uppercase; letter-spacing:1.8px; margin-bottom:8px;">
                      One-Time Verification Code
                    </div>
                    <div style="font-size:34px; font-weight:900; letter-spacing:10px; color:#1E3A8A; font-family:monospace;">
                      ${otp}
                    </div>
                    <div style="font-size:12px; font-weight:600; color:#64748B; margin-top:8px;">
                      Valid for <strong>10 minutes</strong> only
                    </div>
                  </td>
                </tr>
              </table>

              <!-- ACCOUNT DETAILS TABLE -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#F8FAFC; border:1px solid #E2E8F0; border-radius:14px; margin-bottom:20px;">
                <tr>
                  <td colspan="2" style="padding:12px 16px 8px; font-size:11px; font-weight:800; color:#64748B; text-transform:uppercase; letter-spacing:1.2px; border-bottom:1px solid #E2E8F0;">
                    Request &amp; Account Details
                  </td>
                </tr>
                <tr>
                  <td style="padding:10px 16px 6px; font-size:12.5px; color:#64748B; width:40%;">Account Holder</td>
                  <td style="padding:10px 16px 6px; font-size:13px; font-weight:700; color:#0F172A; text-align:right;">${userName || 'N/A'}</td>
                </tr>
                <tr>
                  <td style="padding:6px 16px; font-size:12.5px; color:#64748B;">Role</td>
                  <td style="padding:6px 16px; font-size:13px; font-weight:700; color:#0F172A; text-align:right;">${roleLabel}</td>
                </tr>
                ${loginId ? `
                <tr>
                  <td style="padding:6px 16px; font-size:12.5px; color:#64748B;">Login ID</td>
                  <td style="padding:6px 16px; font-size:13px; font-weight:700; color:#0F172A; text-align:right;">${loginId}</td>
                </tr>` : ''}
                ${accountId ? `
                <tr>
                  <td style="padding:6px 16px; font-size:12.5px; color:#64748B;">Roll / Emp ID</td>
                  <td style="padding:6px 16px; font-size:13px; font-weight:700; color:#2563EB; text-align:right;">${accountId}</td>
                </tr>` : ''}
                <tr>
                  <td style="padding:6px 16px 12px; font-size:12.5px; color:#64748B;">Requested On</td>
                  <td style="padding:6px 16px 12px; font-size:12.5px; font-weight:600; color:#334155; text-align:right;">${requestTime} IST</td>
                </tr>
              </table>

              <!-- SECURITY NOTICE -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="background-color:#FFF7ED; border-left:4px solid #F97316; border-radius:10px; padding:12px 14px;">
                    <p style="margin:0; font-size:12px; line-height:1.55; color:#9A3412;">
                      <strong>Security Tip:</strong> Never share this OTP with anyone. School administrators or EduFlowAI support will never ask you for your OTP or password. If you did not request this reset, you can safely ignore this email.
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- FOOTER -->
          <tr>
            <td style="background-color:#F8FAFC; padding:18px 24px; text-align:center; border-top:1px solid #E2E8F0;">
              <p style="margin:0; font-size:11.5px; font-weight:700; color:#64748B;">
                Automated security message from ${senderName}
              </p>
              <p style="margin:4px 0 0; font-size:11px; color:#94A3B8;">
                Powered by SoleristicAI • Please do not reply to this email
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>
    `;

    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
            'accept': 'application/json',
            'api-key': apiKey,
            'content-type': 'application/json'
        },
        body: JSON.stringify({
            sender: { name: senderName, email: senderEmail },
            to: [{ email: toEmail, name: userName || 'User' }],
            subject: `${otp} — Password Reset OTP for ${senderName}`,
            htmlContent
        })
    });

    if (!response.ok) {
        const errBody = await response.text();
        console.error('BREVO_EMAIL_ERROR:', response.status, errBody);
        throw new Error('Failed to send OTP email. Please try again shortly.');
    }

    return { sent: true, devMode: false };
};

module.exports = { sendOTPEmail };