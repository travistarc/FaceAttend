class MailSender{
    nodemailer;
    gmail;
    mailfrom;
    tomail;
    sub;
    message;
    
    constructor(to, sub, msg){
        this.mailfrom = process.env.EMAIL_FROM || 'travisos-pp22@student.tarc.edu.my';
        this.tomail = to;
        this.sub = sub;
        this.message = msg;
        this.nodemailer = require('nodemailer');
        
        // Gmail SMTP
        this.gmail = this.nodemailer.createTransport({
            service: 'gmail',
            auth: {
                user: process.env.GMAIL_USER || 'travisos-pp22@student.tarc.edu.my',
                pass: process.env.GMAIL_APP_PASSWORD || 'smbujbwmdrmhywux'
            }
        });
        
        console.log('Mail obj created')
    }

    send(){
      console.log("sending mail")
      var mailOptions = {
        from: this.mailfrom,
        to: this.tomail,
        subject: this.sub,
        html: this.message,
      };
      

      
      return new Promise((resolve, reject) => {
        this.gmail.sendMail(mailOptions, function(error, info){
          if (error) {
            console.error('Email error:', error);
            resolve({ error: true, message: error.message });
          } else {
            console.log('Email sent:', info.response);
            resolve(info);
          }
        });
      });
    }

    // for the password reset
    sendMail(email, subject, htmlContent) {
      return new Promise((resolve, reject) => {
        const mailOptions = {
          from: this.mailfrom,
          to: email,
          subject: subject,
          html: htmlContent
        };
        
        
        this.gmail.sendMail(mailOptions, function(error, info) {
          if (error) {
            console.error('Email error:', error);
            resolve({ error: true, message: error.message });
          } else {
            console.log('Email sent:', info.response);
            resolve(info);
          }
        });
      });
    }
}

module.exports = MailSender;

