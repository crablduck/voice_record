import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { Toaster } from 'sonner';
import Layout from './components/Layout';
import Home from './pages/Home';
import Projects from './pages/Projects';
import Recording from './pages/Recording';
import MinutesGenerate from './pages/MinutesGenerate';
import RequirementTracking from './pages/RequirementTracking';
import Timeline from './pages/Timeline';
import History from './pages/History';

function App() {
  return (
    <Router>
      <div className="min-h-screen bg-gray-50">
        <Layout>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/projects" element={<Projects />} />
            <Route path="/recording" element={<Recording />} />
            <Route path="/recording/:projectId" element={<Recording />} />
            <Route path="/minutes/generate/:recordingId" element={<MinutesGenerate />} />
            <Route path="/requirements" element={<RequirementTracking />} />
            <Route path="/requirements/:projectId" element={<RequirementTracking />} />
            <Route path="/timeline" element={<Timeline />} />
            <Route path="/timeline/:projectId" element={<Timeline />} />
            <Route path="/history" element={<History />} />
          </Routes>
        </Layout>
        <Toaster position="top-right" richColors />
      </div>
    </Router>
  );
}

export default App;
