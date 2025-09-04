// Add event listeners for classroom delete links
document.addEventListener('DOMContentLoaded', function() {
    // Find all delete classroom links
    const deleteLinks = document.querySelectorAll('a[href^="/classroom/teacher-classroom/delete/"]');
    
    deleteLinks.forEach(function(link) {
        link.addEventListener('click', function(e) {
            e.preventDefault();
            if (confirm('Are you sure you want to delete this classroom? This action cannot be undone.')) {
                window.location.href = link.getAttribute('href');
            }
        });
    });
}); 