const express=require('express');
const mongoose=require('mongoose');
const cors=require('cors');
const dotenv=require('dotenv');
const http=require('http');
const {Server}=require('socket.io');

dotenv.config();

const app=express();
const httpServer=http.createServer(app);

const io = new Server(httpServer, {
  cors: {
    origin: ['http://localhost:3000', 'https://safeher-safety.vercel.app'],
    methods: ['GET', 'POST']
  }
});

app.use(cors({
  origin: ['http://localhost:3000', 'https://safeher-safety.vercel.app']
}));
app.use(express.json());

const authRoutes=require('./routes/authRoutes');
const contactRoutes=require('./routes/contactRoutes');
const sosRoutes=require('./routes/sosRoutes');
const dangerRoutes=require('./routes/dangerRoutes');
const journeyRoutes=require('./routes/journeyRoutes');
const fakeCallRoutes=require('./routes/fakeCallRoutes');
const settingsRoutes = require('./routes/settingsRoutes');
const chatRoutes = require('./routes/chatRoutes');
app.use('/api/auth',authRoutes);
app.use('/api/contacts',contactRoutes);
app.use('/api/sos',sosRoutes);
app.use('/api/danger',dangerRoutes);
app.use('/api/journey',journeyRoutes);
app.use('/api/fakecall',fakeCallRoutes);
app.use('/api/settings', settingsRoutes);

app.use('/api/chat', chatRoutes);

app.get('/',(req, res) => {
  res.send('SafeHer server is running');
});
io.on('connection',(socket) => {
  console.log('User connected:',socket.id);

  //user joins using their user id

   socket.on('join',(userId) => {
    socket.join(userId);
    console.log(`User ${userId} joined their room`);
  });

  //start to show liv loc
   socket.on('sos:start',(data) => {
    const {userId,latitude,longitude,contactIds }=data;
    console.log(`SOS started by ${userId} at ${latitude}, ${longitude}`);

    //show to each contact
     contactIds.forEach(contactId=>{
      io.to(contactId).emit('sos:location',{
        userId,
        latitude,
        longitude,
        timestamp: new Date()
      });
    });
  });

  //update live loc
  socket.on('location:update',(data)=>{
    const { userId,latitude,longitude,contactIds}=data;
contactIds.forEach(contactId=>{
      io.to(contactId).emit('sos:location',{
        userId,
        latitude,
        longitude,
        timestamp:new Date()
      });
    });
  });

  //user is safe, sends this message to all contacts
  socket.on('sos:stop',(data)=>{
    const {userId,contactIds}=data;
    console.log(`SOS stopped by ${userId}`);

    contactIds.forEach(contactId => {
      io.to(contactId).emit('sos:ended', {
        userId,
        message: 'User is now safe'
      });
    });
  });

  //disconnect
  socket.on('disconnect', () => {
    console.log('User disconnected:', socket.id);
  });
});

//makes io acessible to routes
app.set('io',io);

//connect to mongoDB
mongoose.connect(process.env.MONGO_URI)
  .then(()=>{
    console.log('MongoDB connected');
    httpServer.listen(process.env.PORT||5000,()=>{
      console.log(`Server running on port 5000`);
    });
  })
  .catch((err) => console.log('DB Error:',err));
