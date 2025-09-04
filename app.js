var createError = require('http-errors');
var express = require('express');
var bodyParser= require('body-parser');
var path = require('path');

var cookieParser = require('cookie-parser');
var logger = require('morgan');
var expressHbs = require('express-handlebars');
var mongoose = require('mongoose');
var session = require('express-session');
var passport = require('passport'); 
var flash = require('connect-flash');
const validator= require('express-validator');
var MongoStore= require('connect-mongo')(session);
const Handlebars = require('handlebars');
const {allowInsecurePrototypeAccess} = require('@handlebars/allow-prototype-access');

var indexRouter = require('./routes/index');
var userRouter = require('./routes/user');
var classrouter = require('./routes/classroom');
var apiRouter = require('./routes/api');
var leaveRouter = require('./routes/leave');
var coursesRouter = require('./routes/courses');

var appealModel = require('./models/appeal');

const { expirePendingLeaves } = require('./utils/leaveExpiry');

var app = express();


process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception:', {
    message: err.message,
    stack: err.stack,
    timestamp: new Date().toISOString()
  });

});

process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);

});

mongoose.connect('mongodb://localhost:27017/attendance_portal',{useNewUrlParser: true, useUnifiedTopology: true, useCreateIndex: true})

require('./config/passport');

const hbs=expressHbs.create({
  defaultLayout: 'layout',
  extname: '.hbs',
  handlebars: allowInsecurePrototypeAccess(Handlebars),

  //create custom helpers
  helpers:{
    maxItems:function(arg,context,options){
      items=[]
      if(context.length<=arg)
        limit=context.length
      else
        limit=arg
      for (var i = 0;i<limit; i++) {
         items.push(options.fn(context[i]));
      }
      item=items.join(' ')
      return item;
    },
    formatDate: function(date) {
      if (!date) return '';
      const d = new Date(date);
      return d.toLocaleDateString('en-US', { 
        year: 'numeric', 
        month: 'short', 
        day: 'numeric'
      });
    },
    formatDateOnly: function(date) {
      if (!date) return '';
      const d = new Date(date);
      return d.toLocaleDateString('en-US', { 
        year: 'numeric', 
        month: 'short', 
        day: 'numeric'
      });
    },
    formatDateTime: function(date) {
      if (!date) return '';
      const d = new Date(date);
      return d.toLocaleDateString('en-US', { 
        year: 'numeric', 
        month: 'short', 
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
    },
    firstChar: function(str) {
      if (!str) return '';
      return str.charAt(0).toUpperCase();
    },
    ifEquals: function(arg1, arg2, options) {
      return (arg1 == arg2) ? options.fn(this) : options.inverse(this);
    },
    eq: function(a, b) {
      return a === b;
    },
    lte: function(a, b) {
      return a <= b;
    },
    ne: function(a, b) {
      return a !== b;
    },
    json: function(context) {
      return JSON.stringify(context);
    },
    lookup: function(obj, field) {
      return obj && obj[field];
    },
    ifCond: function (v1, operator, v2, options) {
          switch (operator) {
              case '==':
                  return (v1 === v2) ? options.fn(this) : options.inverse(this);
              case '===':
                  return (v1 === v2) ? options.fn(this) : options.inverse(this);
              case '!=':
                  return (v1 !== v2) ? options.fn(this) : options.inverse(this);
              case '!==':
                  return (v1 !== v2) ? options.fn(this) : options.inverse(this);
              case '<':
                  return (v1 < v2) ? options.fn(this) : options.inverse(this);
              case '<=':
                  return (v1 <= v2) ? options.fn(this) : options.inverse(this);
              case '>':
                  return (v1 > v2) ? options.fn(this) : options.inverse(this);
              case '>=':
                  return (v1 >= v2) ? options.fn(this) : options.inverse(this);
              case '&&':
                  return (v1 && v2) ? options.fn(this) : options.inverse(this);
              case '||':
                  return (v1 || v2) ? options.fn(this) : options.inverse(this);
              default:
                  return options.inverse(this);
          }
    },
    range: function(start, end) {
      var result = [];
      for (var i = start; i <= end; i++) {
        result.push(i);
      }
      return result;
    },
    multiply: function(a, b) {
      return a * b;
    },
    subtract: function(a, b) {
      return a - b;
    },
    calculateDuration: function(fromDate, toDate) {
      if (!fromDate || !toDate) return 0;
      const from = new Date(fromDate);
      const to = new Date(toDate);
      const diffTime = Math.abs(to - from);
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;
      return diffDays;
    },
    getStatusBadge: function(status) {
      switch(status) {
        case 'pending':
          return 'badge-warning';
        case 'approved':
          return 'badge-success';
        case 'rejected':
          return 'badge-danger';
        case 'expired':
          return 'badge-dark';
        default:
          return 'badge-secondary';
      }
    },
    calculateDays: function(fromDate, toDate) {
      if (!fromDate || !toDate) return 0;
      
      // Create new Date objects to avoid modifying the originals
      const from = new Date(fromDate);
      const to = new Date(toDate);
      
      // Set both dates to midnight to avoid time zone issues (only for calculation)
      from.setHours(0, 0, 0, 0);
      to.setHours(0, 0, 0, 0);
      
      const diffTime = Math.abs(to - from);
      const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24)) + 1;
      return diffDays;
    },
    gt: function(a, b) {
      return parseFloat(a) > parseFloat(b);
    },
    gte: function(a, b) {
      return parseFloat(a) >= parseFloat(b);
    },
    lt: function(a, b) {
      return parseFloat(a) < parseFloat(b);
    },
    add: function(a, b) {
      return parseInt(a) + parseInt(b);
    },
    statusColor: function(status) {
      switch(status) {
        case 'pending':
          return 'warning';
        case 'approved':
          return 'success';
        case 'rejected':
          return 'danger';
        case 'expired':
          return 'dark';
        default:
          return 'secondary';
      }
    },
    compare: function(a, operator, b, options) {
      let result;
      switch (operator) {
        case '==':
          result = (a == b);
          break;
        case '===':
          result = (a === b);
          break;
        case '!=':
          result = (a != b);
          break;
        case '!==':
          result = (a !== b);
          break;
        case '<':
          result = (parseFloat(a) < parseFloat(b));
          break;
        case '<=':
          result = (parseFloat(a) <= parseFloat(b));
          break;
        case '>':
          result = (parseFloat(a) > parseFloat(b));
          break;
        case '>=':
          result = (parseFloat(a) >= parseFloat(b));
          break;
        default:
          result = false;
      }
      
      // If used with {{#if (compare ...)}} - return boolean
      if (!options || !options.fn) {
        return result;
      }
      
      // If used as {{#compare ...}} block helper - use options.fn/inverse
      return result ? options.fn(this) : options.inverse(this);
    },
    gt: function(a, b) {
      return parseFloat(a) > parseFloat(b);
    },
    gte: function(a, b) {
      return parseFloat(a) >= parseFloat(b);
    },
    section: function(name, options) {
      if (!this._sections) this._sections = {};
      this._sections[name] = options.fn(this);
      return null;
    },
    substring: function(str, start, end) {
      if (!str) return '';
      return str.substring(start, end);
    },
    switch: function(value, options) {
      this._switch_value_ = value;
      this._switch_break_ = false;
      var html = options.fn(this);
      delete this._switch_value_;
      delete this._switch_break_;
      return html;
    },
    case: function(value, options) {
      if (value === this._switch_value_) {
        this._switch_break_ = true;
        return options.fn(this);
      }
    },
    default: function(options) {
      if (!this._switch_break_) {
        return options.fn(this);
      }
    }
  }
})

// view engine setup
app.engine('.hbs',hbs.engine);

app.set('views', path.join(__dirname, 'views'));
app.set('view engine', 'hbs');

app.use(logger('dev'));
app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(validator());
app.use(cookieParser());
app.use(session({
  secret: 'mysupersecret',
  resave: false,
  saveUninitialized: false,
  store: new MongoStore({mongooseConnection: mongoose.connection}),
  cookie: {maxAge: 100*60*1000}
}));
app.use(flash());
app.use(passport.initialize());
app.use(passport.session());
app.use(express.static(path.join(__dirname, 'public')));


app.use(function(req, res, next) {
  res.locals.login = req.isAuthenticated();
  res.locals.session = req.session;
  next();
});

app.use('/classroom', classrouter);
app.use('/user', userRouter);
app.use('/api', apiRouter);
app.use('/leave', leaveRouter);
app.use('/courses', coursesRouter);
app.use('/', indexRouter);

// catch 404 and forward to error handler
app.use(function(req, res, next) {
  next(createError(404));
});

// Global error catching middleware for any unhandled errors
app.use(function(err, req, res, next) {
  // Handle session-related errors during attendance
  if (err.message && (err.message.includes('session') || err.message.includes('attendance'))) {
    console.error('Session/Attendance error:', err.message);
    return res.status(500).render('error-500', {
      title: 'Session Error',
      error: { message: 'Session interrupted during attendance. Please start a new session.' },
      url: req.originalUrl
    });
  }
  
  // Handle attendance process errors (check URL patterns)
  if (req.originalUrl && (req.originalUrl.includes('attendance') || req.originalUrl.includes('take-attendance') || req.originalUrl.includes('session'))) {
    console.error('Error during attendance process:', err.message);
    return res.status(500).render('error-500', {
      title: 'Attendance Error',
      error: { message: 'Error occurred during attendance process. Please try again.' },
      url: req.originalUrl
    });
  }
  
  next(err);
});

// error handler
app.use(function(err, req, res, next) {
  // set locals, only providing error in development
  res.locals.message = err.message;
  res.locals.error = req.app.get('env') === 'development' ? err : {};

  // Handle specific MongoDB errors
  let status = err.status || err.statusCode || 500;
  let message = err.message;

  // Handle MongoDB CastError (invalid ObjectId)
  if (err.name === 'CastError') {
    status = 400;
    message = 'Invalid ID format. Please check the URL and try again.';
  }
  
  // Handle MongoDB ValidationError
  if (err.name === 'ValidationError') {
    status = 400;
    message = 'Invalid data provided. Please check your input and try again.';
  }
  
  // Handle reference errors (like undefined variables)
  if (err.name === 'ReferenceError') {
    status = 500;
    message = 'A server error occurred. Please try again later.';
  }

  res.status(status);

  // Log error for server monitoring
  if (status >= 500) {
    console.error('Server Error:', {
      message: err.message,
      stack: err.stack,
      url: req.originalUrl,
      method: req.method,
      timestamp: new Date().toISOString(),
      userAgent: req.get('User-Agent'),
      ip: req.ip
    });
  }

  // Route to appropriate error page based on status code
  switch (status) {
    case 400:
      res.render('error-404', {
        title: 'Invalid Request',
        error: { message: message },
        url: req.originalUrl
      });
      break;
    case 401:
      // For unauthorized access, redirect to login instead of showing error page
      res.redirect('/user/login');
      break;
    case 403:
      res.render('error-403', {
        title: 'Access Denied',
        error: { message: message },
        url: req.originalUrl
      });
      break;
    case 404:
      res.render('error-404', {
        title: 'Page Not Found',
        error: { message: message },
        url: req.originalUrl
      });
      break;
    case 500:
    case 503:
    default:
      res.render('error-500', {
        title: 'Server Error',
        error: { message: message },
        url: req.originalUrl
      });
      break;
  }
});

port=3003
const server = app.listen(port, '0.0.0.0', function(err){
  if(err){
    console.log("Error starting server:", err)
  }
  else{
    console.log("Server running at http://localhost:" + port)
    console.log("Server also available at http://127.0.0.1:" + port)
    console.log("Server listening on all interfaces (0.0.0.0:" + port + ")")
    
    // Start the leave expiry scheduler
    startLeaveExpiryScheduler();
  }
});

// Set server timeout to prevent hanging requests
server.timeout = 30000; // 30 seconds

// Handle server errors
server.on('error', (err) => {
  console.error('Server error:', err);
});

// Handle client errors
server.on('clientError', (err, socket) => {
  console.error('Client error:', err.message);
  socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
});

// Function to start the leave expiry scheduler
function startLeaveExpiryScheduler() {
  console.log('Starting leave expiry scheduler...');
  
  // Run immediately on startup
  expirePendingLeaves().catch(err => {
    console.error('Error in initial leave expiry check:', err);
  });
  
  // Schedule to run every 24 hours (86400000 milliseconds)
  setInterval(async () => {
    try {
      console.log('Running scheduled leave expiry check...');
      await expirePendingLeaves();
    } catch (error) {
      console.error('Error in scheduled leave expiry check:', error);
    }
  }, 24 * 60 * 60 * 1000); // 24 hours in milliseconds
  
  console.log('Leave expiry scheduler started successfully');
}


module.exports = app;
